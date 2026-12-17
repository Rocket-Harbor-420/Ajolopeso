# Optional WDK / Base USDC integration

Version 0.1.0 is an integration candidate, with no production payment execution. It provides an EIP-1193 account connection helper and a server-side read-only quote using the pinned Tether WDK EVM package. It does not generate or accept private keys, sign, approve allowances, broadcast transactions, or certify settlement. The main API does not depend on this package.

## Run locally

From this directory, run `npm ci --ignore-scripts` and `npm test`. Node.js 20 or newer is required. The lockfile pins the dependency tree. The tests use fake providers and do not move funds.

For an optional live, read-only check, run `node scripts/public-readonly-check.mjs`. It queries the public Base RPC by default using fixed public sample addresses. Set `BASE_READONLY_RPC_URL` to use a trusted HTTPS RPC instead. The output never includes the endpoint URL. Results can report an advisory fee estimate or insufficient balance. The check does not sign, send or verify a payment.

## Integration

1. On an explicit connect-button click, call `connectBasePayer(window.ethereum)` from `connect.mjs`. It checks Base mainnet before and after requesting account access. Handle wallet rejection and network changes in the UI. This only identifies an account and does not prove ownership.
2. Obtain the recipient and amount from the server's current order, then call `quoteBaseUsdcPayment({ payer, recipient, amountAtomic, rpcUrl })` from `quote.mjs` on a trusted server. Supply an operator-configured HTTPS Base RPC. Do not accept a user-provided RPC URL. USDC uses six decimal places.
3. Show the returned estimate and status as advisory. `executionFeeEstimateWei` may omit Base L1 data fees and is not a guaranteed total. An insufficient token balance returns no fee estimate. Never expose RPC credentials to the browser.
4. Continue through the existing Ajolopeso checkout and its explicit wallet confirmation. Revalidate the order, network, token, amount and recipient immediately before any payment. Use the existing server-side receipt verification and persistent single-use claim to reconcile it. A quote or connected wallet never marks an order paid.

The WDK read-only integration uses one RPC for quotes. Production settlement still requires the independently configured RPC providers and finality checks of the Ajolopeso API. No WDK signing or custody integration is enabled. Review the pinned prerelease dependency and its licensing before enabling this optional component in a production release.

References include the [WDK EVM API](https://docs.wdk.tether.io/sdk/wallet-modules/wallet-evm/api-reference/) and [Ajolopeso merchant API](../../../../server/README.md).
