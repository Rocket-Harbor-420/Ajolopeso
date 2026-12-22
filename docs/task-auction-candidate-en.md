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
node agents/task-market/prepare-auction.mjs --rpc https://mainnet.base.org --auction AUCTION_ADDRESS --resolver RESOLVER_ADDRESS --terms terms.txt --deadline 2027-01-15T18:00:00Z --work-hours 48 --usdc 10
```

The command checks the finalized bytecode hash and requires open intake before preparing allowances. Use `--ajop AMOUNT` instead of `--usdc` for AJOP funding. Review the network, recipients, amounts, allowances and calldata before signing. Revoke any remaining allowance if opening fails. The USDC quote expires after ten minutes. ETH is required for gas. The example does not imply a deployed auction.

## Deployment preparation

New deployments start with intake paused. The deployer is the initial guardian and can propose a replacement through proposeGuardian. The candidate must accept through acceptGuardian from its own address. Proposing the zero address cancels a proposal. Only the guardian may call setIntakePaused. Pausing blocks new openings while leaving existing task actions and withdrawals available. The guardian cannot withdraw other users' funds. The contract has no unilateral recovery if guardian access is lost. Transfer the role to recoverable control before losing access.

The following command checks dependencies at a finalized Base block, compiles the candidate and simulates creation. It produces an unsigned transaction. The example budget is a proposal that requires operator authorization.

```text
node agents/task-market/prepare-auction-deployment.mjs --sender PUBLIC_ADDRESS --budget-eth 0.00002
```

The script checks the chain, registered contract code, sale dependencies, creation hash, pending nonce, balance and fee estimate. The predicted address depends on the nonce. Output includes creation data and the simulated runtime hash. L1 and operator fees can change and are not capped by the transaction. Run preparation again and review the transaction in the wallet before signing. The script never signs or broadcasts.

This version's creation hash is 0x68b74363df9f3937eb5b8dd397eff1fa03885c337375cf2f4352d8404317bbd9. On December 22, at finalized block 73713764, a simulation produced runtime hash 0x50a4ab25c5b457b762ec468f9f60d3c73122d82811199055d923fbd2aa049136 and a fee estimate with margin of 0.000015221595297012 ETH. This is a historical observation. Activation and subsequent operations require separate budgets.

After an authorized deployment, verify the finalized receipt, actual code, dependencies, guardian and paused state. Confirm guardian control and recovery before authorizing a separate transaction to open intake. The interface permits viewing and servicing existing tasks while intake is paused.

### Post-deployment verification

Once a creation transaction is finalized, query two RPC providers run by different operators. The verifier checks the creation transaction, canonical receipt, common finalized block, bytecode, dependencies and expected guardian. It requires no pending guardian and paused intake.

```text
node agents/task-market/verify-auction-deployment.mjs --tx CREATION_HASH --guardian GUARDIAN_ADDRESS --rpc-a https://mainnet.base.org --rpc-b https://base-mainnet.g.alchemy.com/public
```

The output contains a disabled candidate configuration and activation call data requiring separate guardian approval. It never signs, broadcasts or changes public configuration. Public RPCs may be rate-limited, disagree or lack historical state. Use suitable providers and verify again if this occurs. Different hostnames alone do not establish independence.

## Review before production

Review bytecode and dependencies, token and sale pause behavior, allowances, custody, delivery privacy, dispute resolution, tax and commercial terms. Seek independent review and further tests of invariants, token failures and transaction manipulation. Establish publication, selection, evidence, monitoring and incident procedures. Do not fund the contract with real assets before approving these controls and the budget.

Local tests use simulated tokens and a sale. Install ganache@7.9.2 in an isolated temporary directory, set GANACHE_ROOT to it and run node --test agents/task-market/auction.test.mjs agents/task-market/prepare-auction.test.mjs agents/task-market/estimate-auction-deployment.test.mjs agents/task-market/prepare-auction-deployment.test.mjs. GitHub Actions reproduces the tests without deploying.

[Versión en español](task-auction-candidate-es.md)
