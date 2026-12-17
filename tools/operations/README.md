# Merchant candidate monitoring

Run from the repository root with Node.js 22 or newer.

```sh
node --test tools/operations/monitor-merchant-candidate.test.mjs
node tools/operations/monitor-merchant-candidate.mjs --url https://merchant.example
```

The default expects payments to be paused. Use `--expect-active` only to
observe an already authorized active deployment. The command performs one
GET each to `/healthz` and `/readyz`, with no retries or write operations.
It exits 1 for an unhealthy or unexpected state and 2 for invalid arguments.
Its output reports aggregate RPC health and 429 counts without endpoint URLs.

This monitor targets the Base/USDC merchant candidate schema. It does not
verify settlement, operator recovery, or authorization to launch. Keep it
outside the frozen production source candidate and run it at a reasonable
interval compatible with the configured RPC providers' quotas.
