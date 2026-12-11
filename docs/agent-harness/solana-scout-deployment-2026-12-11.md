# Solana scout deployment record

- Date: 2026-12-11 UTC.
- Operator project: Ajolopeso / Harbor Crew by Work Map.
- Source release: `agents/coingecko-solana-scout/solana-token-research.mjs`, version 1.0.1.
- Public deployment commit: `bf8b4a6af94e6ae611be436c17b0254f3266ca4d` on the repository default branch `main`.
- Workflow: `.github/workflows/solana-token-scout.yml`; daily at 13:00 UTC, manual dispatch accepts one public Solana mint, standard `ubuntu-24.04` runner, five-minute timeout, contents read-only, checkout credentials disabled.
- Public workflow page showed zero runs at the time of this record. A manual dispatch was not possible from this environment because the available GitHub CLI credential returned HTTP 401. The first scheduled run remains pending; deployment of the workflow file is confirmed, execution by GitHub is not yet confirmed.

## Local reproducibility

A local run against the Wrapped SOL mint completed at `2026-12-11T04:04:48Z`, exit code 0. It made four public GET requests, all HTTP 200. SHA-256 of the raw responses:

| Endpoint | Response SHA-256 |
|---|---|
| GeckoTerminal token record | `bb0fd367a6da3ff612f440d4be9b04cea0fac7c14f9236bf0108242fab975e4c` |
| GeckoTerminal first-page pools | `cb7cfbbf6d7a52eef7088a090ffaca84650ddfc3a0e5ddba8d5d449b26ad63a4` |
| GeckoTerminal spot price | `e2ecdd56305254922e781bc23689a8e0bea264d64afff5ed395fe8d58324f155` |
| CoinGecko global spot price | `48f612bcd480f71c464d03fe00b70441b19513a76989672392f36d6503bef49d` |

The API returned a GeckoTerminal price of USD 58.071066 and a CoinGecko reference of USD 57.95. It also returned 20 relationship-matched pool rows and API-reported first-page reserves of USD 5,855,711,800, with a largest returned-pool share of 31.53%. Pool names included repeated `MONERO / SOL` entries. This is an anomalous-looking API response and is recorded only as what the endpoints returned; pool composition, reserve figures, and their economic meaning have not been independently validated. The scout now confirms the requested mint is present in each pool's base/quote relationship and reports the mint-side price instead of an ambiguous pool token price, but that identity check does not validate the reported liquidity or the underlying market.

An invalid mint was rejected locally before any network request. `node --check` and `git diff --check` passed. No credentials, wallet, signing, transaction, paid provider, or paid runner were used. No project payment or income resulted: received revenue remains USD 0 from this work. Standard GitHub-hosted runners are free for public repositories under [GitHub Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage); provider policies and availability may change.

## Control and rollback

The job has no secrets or persistent data store. The operator can stop future scheduled runs by disabling or deleting the workflow in GitHub Actions. Each run log and summary is retained by GitHub according to repository settings; local outputs are not uploaded as artifacts. The public source and documentation are reversible through Git history.
