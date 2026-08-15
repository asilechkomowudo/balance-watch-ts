import type { BalanceReader } from './rpc.ts';

export interface WatchEvent {
  type: 'balance';
  address: string;
  balanceWei: string;
  balanceEth: string;
  deltaWei: string | null;
  observedAt: string;
}

export interface WatchOptions {
  intervalMs: number;
  once?: boolean;
  signal?: AbortSignal;
  now?: () => Date;
}

export function formatEther(wei: bigint): string {
  const negative = wei < 0n;
  const absolute = negative ? -wei : wei;
  const whole = absolute / 10n ** 18n;
  const fraction = (absolute % 10n ** 18n)
    .toString()
    .padStart(18, '0')
    .replace(/0+$/, '');
  const body = fraction.length > 0 ? `${whole}.${fraction}` : whole.toString();
  return negative ? `-${body}` : body;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('aborted'));
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onAbort = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      reject(new Error('aborted'));
    };
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function* watchBalance(
  address: string,
  readBalance: BalanceReader,
  options: WatchOptions,
): AsyncGenerator<WatchEvent> {
  let previous: bigint | null = null;
  const now = options.now ?? (() => new Date());
  while (!options.signal?.aborted) {
    const balance = await readBalance(address);
    const delta = previous === null ? null : balance - previous;
    previous = balance;
    yield {
      type: 'balance',
      address,
      balanceWei: balance.toString(),
      balanceEth: formatEther(balance),
      deltaWei: delta === null ? null : delta.toString(),
      observedAt: now().toISOString(),
    };
    if (options.once) {
      return;
    }
    await delay(options.intervalMs, options.signal);
  }
}

export function encodeEvent(event: WatchEvent): string {
  return `${JSON.stringify(event)}\n`;
}
