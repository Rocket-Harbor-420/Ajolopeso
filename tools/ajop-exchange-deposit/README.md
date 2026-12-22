# AJOP Base deposit evidence

This read-only tool checks one ERC-20 Transfer log for the deployed AJOP contract on Base mainnet. It requires a successful, canonical, finalized receipt from two distinct HTTPS RPC origins. It rejects mint events, self-transfers, wrong recipients and amounts, removed logs, and missing or ambiguous log indexes. The caller supplies the expected recipient and amount in atomic units.

Run with Node.js 20 or later from the repository root.

```sh
node --test tools/ajop-exchange-deposit/review.test.mjs
node tools/ajop-exchange-deposit/review.mjs path/to/claim.json
```

The claim contains `chainId` 8453, `token` equal to the AJOP contract, `transactionHash`, decimal-string `logIndex`, `recipient`, and decimal-string `amountAtomic`. An optional `sender` restricts the source address. Set `AJOP_RPC_PRIMARY` and `AJOP_RPC_SECONDARY` to use approved HTTPS RPC endpoints. The default origins are Tenderly Base Gateway and Base Mainnet RPC. Distinct origins do not guarantee independent infrastructure.

The public `mint-not-deposit.json` example uses a real initial issuance event. The command must fail with `mint_is_not_deposit`. It is a negative live check and does not represent a customer deposit.

The tool returns evidence only. An exchange must separately authenticate its deposit address and customer assignment, persist a unique key for chain, transaction and log index, handle reconciliation and crediting atomically, and enforce its own custody, compliance and risk policies. No wallet is connected and no transaction is signed or broadcast.
