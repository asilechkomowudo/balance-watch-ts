# balance-watch-ts

A small TypeScript instrument for observing an address balance through a JSON-RPC endpoint. It samples `eth_getBalance` at a fixed interval and writes one JSONL record per observation; the first record has a null delta, later records carry signed wei changes.

The transport remains deliberately thin: standard JSON-RPC requests are posted to the supplied URL, and the returned hex quantity is parsed with `BigInt`. Records are append-only and stable for downstream stream processing.

The watcher does not retry failed RPC calls; a transport error ends the stream with a non-zero exit code.

```sh
node --experimental-strip-types src/cli.ts 0xabc... --rpc http://localhost:8545 --interval 5000
```

Tests run with `node --test --experimental-strip-types`.
