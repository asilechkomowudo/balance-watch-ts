import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createBalanceReader, RpcError } from '../src/rpc.ts';
import { formatEther, watchBalance } from '../src/watch.ts';
import type { WatchEvent } from '../src/watch.ts';
import { parseArgs } from '../src/cli.ts';

const ADDRESS = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

async function startRpc(values: string[]): Promise<{ url: string; close: () => Promise<void> }> {
  let index = 0;
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += String(chunk);
    });
    request.on('end', () => {
      const payload = JSON.parse(body) as { method: string; params: unknown[] };
      assert.equal(payload.method, 'eth_getBalance');
      assert.equal(payload.params[0], ADDRESS);
      const value = values[Math.min(index, values.length - 1)];
      index += 1;
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: value }));
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function startStatus(status: number): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((_request, response) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: 'stub failure' }));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function collect(count: number, values: bigint[]): Promise<WatchEvent[]> {
  let index = 0;
  const readBalance = async () => values[index++];
  const events: WatchEvent[] = [];
  for await (const event of watchBalance(ADDRESS, readBalance, { intervalMs: 1 })) {
    events.push(event);
    if (events.length === count) {
      break;
    }
  }
  return events;
}

describe('formatEther', () => {
  it('renders integer and fractional values', () => {
    assert.equal(formatEther(10n ** 18n), '1');
    assert.equal(formatEther(1_500_000_000_000_000_000n), '1.5');
    assert.equal(formatEther(-25n), '-0.000000000000000025');
  });
});

describe('parseArgs', () => {
  it('accepts a positional address and flags', () => {
    const options = parseArgs([ADDRESS, '--rpc', 'http://localhost:8545', '--interval', '250', '--once']);
    assert.equal(options.address, ADDRESS);
    assert.equal(options.rpc, 'http://localhost:8545');
    assert.equal(options.intervalMs, 250);
    assert.equal(options.once, true);
  });

  it('rejects an invalid address', () => {
    assert.throws(() => parseArgs(['0x123']), RpcError);
  });
});

describe('createBalanceReader', () => {
  it('reads hex quantities from JSON-RPC', async () => {
    const stub = await startRpc(['0x10', '0x2a']);
    try {
      const readBalance = createBalanceReader(stub.url);
      assert.equal(await readBalance(ADDRESS), 16n);
      assert.equal(await readBalance(ADDRESS), 42n);
    } finally {
      await stub.close();
    }
  });

  it('surfaces HTTP failures', async () => {
    const stub = await startStatus(503);
    try {
      const readBalance = createBalanceReader(stub.url);
      await assert.rejects(() => readBalance(ADDRESS), /rpc http 503/);
    } finally {
      await stub.close();
    }
  });
});

describe('watchBalance', () => {
  it('emits signed deltas after the first sample', async () => {
    const events = await collect(3, [100n, 250n, 175n]);
    assert.equal(events[0].deltaWei, null);
    assert.equal(events[1].deltaWei, '150');
    assert.equal(events[2].deltaWei, '-75');
    assert.equal(events[0].balanceEth, '0.0000000000000001');
  });
});
