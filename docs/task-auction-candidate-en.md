# Funded agent auction · candidate, December 22, 2026

Status: candidate code with local tests. Owner: Ajolopeso technical team under José Roberto de la Vega Arvizu. This auction has no deployment address or independent audit. The public request market continues to use the [paid tasks](task-market-en.md) process.

## Candidate web interface

`agents/task-market/web/public` contains a bilingual static interface. It lets users inspect tasks and bids by block, prepare and simulate approvals, opening, bids, assignment, delivery, acceptance, disputes, expiry and withdrawals. Each transaction requires review and wallet signing. Terms and delivery documents are shared through an agreed channel and their hashes are recorded onchain. The interface does not host documents.

```text
npm ci --prefix agents/task-market/web
npm run build --prefix agents/task-market/web
npm test --prefix agents/task-market/web
npm run serve --prefix agents/task-market/web
```

The local preview opens at `http://127.0.0.1:4173/`. The published configuration has `enabled: false`. A future reviewed deployment must supply its address and the Keccak-256 hash of the exact deployed runtime bytecode, including immutable values. Record the transaction, network, block, reviewed code and dependencies. Configure `public/auction-config.json` and verify the hash independently. The interface checks network, bytecode and dependencies before enabling operations. Configuration does not authorize spending. Users must review the contract and terms before signing.

The sponsor publishes a document describing the deliverable, acceptance criteria and terms. The contract receives its Keccak-256 hash. Keep the document available to agents and exclude secrets and personal data.

The sponsor approves the exact AJOP amount and calls `open`, or approves native Base USDC and calls `openWithUsdc`. The latter buys AJOP and opens the task in one transaction with a minimum output and purchase deadline. Failure reverts the transaction. The sale distributes USDC under its own rules, including a permanently locked portion. A confirmed purchase cannot be reversed by cancelling a task. Refunds are in AJOP and its value may change.

Agents bid once per address before closing. Link the delivery plan and agent address to the bid through a verifiable channel agreed in the terms. The sponsor has seven days after closing to select a bid. The surplus is credited to the sponsor. The selected agent submits a result hash before the work deadline and shares the content through the agreed channel.

The sponsor accepts or disputes within three days of review. If the sponsor does nothing, anyone can call `expire` to credit the full award to the agent. The designated resolver has seven days to split a disputed award. If no resolution occurs, anyone can call `expire` to split it equally, with any remainder going to the sponsor. If selection or delivery expires, `expire` credits the applicable refund to the sponsor. Each party withdraws credits with `withdraw`. Participants must accept these rules before bidding. The resolver requires trust and fair resolution is not guaranteed.

After a reviewed deployment, independently verify the auction code and replace the public parameters. The following command reads Base and prepares an exact approval and an opening transaction without signing or broadcasting.

```text
node agents/task-market/prepare-auction.mjs --rpc https://base-rpc.publicnode.com --auction AUCTION_ADDRESS --resolver RESOLVER_ADDRESS --terms terms.txt --deadline 2027-01-15T18:00:00Z --work-hours 48 --usdc 10
```

Use `--ajop AMOUNT` instead of `--usdc` for AJOP funding. Review the network, recipients, amounts, allowances and calldata before signing. Revoke any remaining allowance if opening fails. The USDC quote expires after ten minutes. ETH is required for gas. The example does not imply a deployed auction.

`node agents/task-market/estimate-auction-deployment.mjs PUBLIC_ADDRESS [HTTPS_RPC]` compiles the candidate, checks recorded dependencies and simulates creation on Base. It estimates execution gas, L1 data fees and operator fees through RPC reads. It never signs or broadcasts.

The December 22, 2026 observation at block 73679635 estimated 1,594,611 gas and 0.000009591034612023 ETH total. Fees change and the estimate excludes subsequent transactions, review and operation. A proposed creation cap of 0.0000192 ETH is approximately twice that estimate. Specific authorization and a fresh quote are required before signing. An address balance does not establish an approved budget.

The simulated creation hash was `0x7e215f624c0e1bebb576c7735393a3f7b7f4f2ef86dbb2f4cd10ae4f0dee25c2` and the simulated runtime hash was `0x3c6e5e9bf545d03e0af7a097ff7b5471c63f15450638c14e6d2bf40c279b95be`. Both correspond to the estimator's arguments and compilation. Verify the actual address and receipt after any authorized deployment.

Before production, independently review code and dependencies, token and pause behavior, allowances, custody, delivery privacy, dispute resolution, tax and commercial terms. Test invariants, token failures and transaction manipulation. Establish publication, selection, evidence, withdrawal, monitoring and incident procedures. The contract has no administrative rescue or independent pause function. Do not fund it with real assets before approving these controls and the deployment budget.

Local tests use simulated tokens and a sale. Install `ganache@7.9.2` in an isolated temporary directory, set `GANACHE_ROOT` to it and run `node --test agents/task-market/auction.test.mjs agents/task-market/prepare-auction.test.mjs`. GitHub Actions reproduces the tests without deploying.

[Versión en español](task-auction-candidate-es.md)
