# Funding source scout

A scheduled, read-only monitor for a small set of official funding program pages relevant to Ajolopeso. It records public page status and content hashes as research leads; it does not submit applications or represent eligibility.

## Scope

- Makes HTTPS GET requests only to fixed official URLs defined in the source.
- Rejects redirects and caps request time, response size, and printed excerpts.
- Does not accept arbitrary URLs, use credentials or secrets, create accounts, submit forms, contact people, sign transactions, or spend funds.
- Each response is labeled as a signal for human review. A listed program is not a commitment, confirmed eligibility, or revenue.

## Run locally

```sh
node agents/funding-source-scout/funding-source-scan.mjs
```

The GitHub Actions workflow also supports manual dispatch and a weekly schedule. It has read-only repository permission and runs on a hosted GitHub runner. Review the Actions run output for HTTP status, response size, and SHA-256 content hash.

## Acceptance and recovery

A successful run reports each configured source independently, without following redirects or exceeding the response cap. Network errors and non-200 responses are reported as failures and are not treated as funding opportunities. The operator can stop future runs by disabling the workflow or deleting the branch/workflow. No remote service or persistent agent is installed by this script.
