#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { assertAddress, createBalanceReader } from './rpc.ts';
import { encodeEvent, watchBalance } from './watch.ts';
import type { WatchOptions } from './watch.ts';

export interface CliOptions {
  address: string;
  rpc: string;
  intervalMs: number;
  once: boolean;
}

const USAGE = `Usage: wwatch <address> [options]

Options:
  --rpc <url>         JSON-RPC endpoint (default: http://127.0.0.1:8545)
  --interval <ms>     Polling interval in milliseconds (default: 5000)
  --once              Print one sample and exit
  --help              Show this message
`;

function requireValue(args: string[], index: number, flag: string): string {
  const value = args[index];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${flag} requires a value`);
  }
  return value;
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    address: '',
    rpc: 'http://127.0.0.1:8545',
    intervalMs: 5000,
    once: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--rpc') {
      options.rpc = requireValue(argv, index + 1, '--rpc');
      index += 1;
    } else if (arg === '--interval') {
      const raw = requireValue(argv, index + 1, '--interval');
      const parsed = Number.parseInt(raw, 10);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error('--interval must be a positive integer');
      }
      options.intervalMs = parsed;
      index += 1;
    } else if (arg === '--once') {
      options.once = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`unknown option: ${arg}`);
    } else if (options.address.length === 0) {
      options.address = arg;
    } else {
      throw new Error('only one address may be watched');
    }
  }
  if (options.address.length === 0) {
    throw new Error('address is required');
  }
  assertAddress(options.address);
  return options;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  if (argv.includes('--help')) {
    process.stdout.write(USAGE);
    return 0;
  }
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 2;
  }
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  const readBalance = createBalanceReader(options.rpc);
  const watchOptions: WatchOptions = {
    intervalMs: options.intervalMs,
    once: options.once,
    signal: controller.signal,
  };
  try {
    for await (const event of watchBalance(options.address, readBalance, watchOptions)) {
      process.stdout.write(encodeEvent(event));
    }
    return 0;
  } catch (error) {
    if (controller.signal.aborted) {
      return 130;
    }
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => {
    process.exitCode = code;
  });
}
