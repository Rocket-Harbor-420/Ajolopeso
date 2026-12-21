# Public service monitoring

The scheduled GitHub Actions workflow checks the public health and project
metadata every six hours. It reports availability and flags unexpected changes
to the declared payment and token modes. Its result appears in the workflow
summary. A failed run requires investigation before changing the expectations.

Run locally with Node.js 22 or later.

```sh
node --test agents/public-service-monitor/check.test.mjs
node agents/public-service-monitor/check.mjs
```

These are public metadata checks. They do not verify a payment, custody,
database recovery, a contract deployment or a revenue receipt. Update the
expected modes only as part of an authorized service change.

The current metadata distinguishes the Base coordinator from the unverified
token issuance. The monitor checks the advertised coordinator, chain and
creation transaction against the recorded deployment. Independent chain
verification remains necessary before changing the issuance expectation.
