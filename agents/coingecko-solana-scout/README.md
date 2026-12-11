# Harbor Solana Token Research Agent

Version 1.0.1 is a one-shot, source-visible market-data reporter for one Solana mint. It requests public token metadata, a first-page pool snapshot, a spot-price reference, and, when CoinGecko maps the mint, a CoinGecko global spot reference. It emits Markdown by default or JSON with `--json`.

## Run locally

```sh
node agents/coingecko-solana-scout/solana-token-research.mjs So11111111111111111111111111111111111111112
node agents/coingecko-solana-scout/solana-token-research.mjs So11111111111111111111111111111111111111112 --json
```

The report records the source URL, method, HTTP status, fetch time, response size and SHA-256 response hash. Pool relationship IDs are checked against the requested mint; unmatched rows are excluded. Reserve and volume values remain API-reported and are not independently verified. The snapshot is not proof that market values are complete or correct.

## Public scheduled run

`.github/workflows/solana-token-scout.yml` runs one daily read-only scan for Wrapped SOL and supports manual dispatch for another public mint. Results and failures appear in the GitHub Actions run log and job summary. Runs are ephemeral: no data file or API credential is stored. To stop the scheduled node, disable or remove the workflow. It uses a standard GitHub-hosted runner; this repository currently makes four public GET requests per run and does not use a paid provider plan. Provider terms, rate limits, runner policies and availability may change; check them before relying on future runs.

## Scope and limits

- Fixed HTTPS GET requests to `api.geckoterminal.com` and `api.coingecko.com`; redirects are rejected.
- Up to four requests per run, at least three seconds apart; each request times out after 15 seconds and each response is limited to 1 MiB.
- No API key, wallet, signing, transaction, account creation, user-supplied URL, file write, background process, or model call.
- The workflow accepts only a Solana mint string. Input validation checks base58 syntax and length; it does not prove the mint is legitimate.
- Code-level network controls are not an operating-system sandbox. No machine-wide CPU or memory quota is enforced.
- The first returned pool page may be incomplete, stale, manipulated, or unavailable. Concentration and price-gap flags are internal review heuristics, not safety thresholds, investment advice, or executable arbitrage.
- No contributor is automatically enrolled. Any contributor can review this source and decide independently whether to run a copy. Stop the local process to withdraw; the program has no credentials or persistent access to revoke.

## Public acceptance criteria

A run is reproducible when it exits successfully, reports the requested mint and observed UTC time, identifies the public endpoints and HTTP status for each response, and includes SHA-256 response hashes. Failures are visible in the run log and are not counted as a successful report. This node performs research only: it does not promise or generate payment. Any reward or income claim requires separate evidence of an external, settled payment and its recipient.

## Attribution

Created by José Roberto de la Vega Arvizo, Harbor Crew by Work Map. CoinGecko and GeckoTerminal attribution: https://www.coingecko.com/en/api. See the [GeckoTerminal API documentation](https://api.geckoterminal.com/api/v2/docs).
