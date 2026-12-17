# Ajolopeso Payment Review for Jira

Created under the direction of José Roberto de la Vega Arvizu. This Forge issue panel helps finance and support teams compare an expected Base USDC payment with a public finalized transfer. It never signs or sends funds.

## Workflow

Open an issue and enter an order reference, receiving address, amount in atomic USDC units and transaction hash. Verify the transfer, then explicitly save the evidence to the issue if appropriate. The backend rechecks before saving. The saved property is visible to users who can access the issue. Two public RPC providers receive the transaction hash.

The check requires a successful native USDC transfer on Base, a canonical block at or below the finalized head, one matching transfer log and agreement between both providers. It does not establish that the payer owns an order, prevent the same transaction being used in another issue, or authorize delivery or refunds. Keep financial fulfillment in the merchant system with its own unique transaction claims.

## Local checks

Use Node 24 and run `npm ci --legacy-peer-deps`, `npm test` and `npm audit`. Tests use fixtures and do not move funds. The package override addresses a transitive ProseMirror advisory. Review dependency advisories again before release.

## Forge deployment

1. Install the Atlassian Forge CLI and sign in using the operator's authorized Atlassian developer account with `forge login`.
2. For a new app only, run `forge register` from this directory and choose a personal or developer-space owner. Registration writes the unique app ID to `manifest.yml`. Do not register an existing app again.
3. Run `forge lint`, then `forge deploy --environment development`. Install on an authorized Jira Cloud development site with `forge install --environment development` and select Jira.
4. Open a test issue, verify a finalized public Base USDC transfer, save its evidence and reopen the issue. Confirm invalid and unfinalized transactions are rejected. The development site, app registration and installation link are required for external judging.

No deployed Forge app, installation link or public demonstration video is claimed until verified. Review the current Forge terms and Codegeist rules before registration or submission.

## Codegeist 2026

Category proposed is Apps for Business Teams. The submission requires a functioning Forge app, judge installation link, English instructions and a public YouTube demonstration under five minutes. Deadline is 22 December 2026 at 12:00 Pacific. See the [official rules](https://codegeist2026.devpost.com/rules). No prize or acceptance is guaranteed.
