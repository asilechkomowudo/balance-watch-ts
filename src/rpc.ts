export class RpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RpcError';
  }
}

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;

export function assertAddress(address: string): void {
  if (!ADDRESS_PATTERN.test(address)) {
    throw new RpcError(`invalid address: ${address}`);
  }
}

interface RpcResponse {
  result?: string;
  error?: { code: number; message: string };
}

export type BalanceReader = (address: string) => Promise<bigint>;

export function createBalanceReader(rpcUrl: string, fetchImpl: typeof fetch = fetch): BalanceReader {
  const endpoint = new URL(rpcUrl);
  return async (address: string): Promise<bigint> => {
    assertAddress(address);
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getBalance',
        params: [address, 'latest'],
      }),
    });
    if (!response.ok) {
      throw new RpcError(`rpc http ${response.status}`);
    }
    const payload = (await response.json()) as RpcResponse;
    if (payload.error) {
      throw new RpcError(`rpc error ${payload.error.code}: ${payload.error.message}`);
    }
    if (typeof payload.result !== 'string') {
      throw new RpcError('rpc result is not a quantity');
    }
    return BigInt(payload.result);
  };
}
