# Ajolopeso payment SDK prototype

**Published release:** 0.5.0 · **License:** MIT · **Status:** experimental preview; workspace contains unreleased testnet and Base/USDC receipt-verifier extensions.

The versioned browser modules are published at <https://ajolopeso.tiweedmaster.chatgpt.site/sdk/>. The current release is a prototype and is not yet published to npm. The SDK page includes copy-paste integration and a local QR/NFC transport screen.

Workspace-only TypeScript declaration files now accompany the package's browser component, network registry, receipt verifier, and offline-intent utilities. Package `exports` maps each declared subpath to its `.d.ts` file. These declarations are not part of the published 0.5.0 preview until a new release is built and published.

Type consumer smoke check passed with TypeScript 5.8.3 in strict NodeNext mode for the root widget, merchant verifier and payment-intent subpaths. Runtime import resolution passed for all seven package exports. TypeScript remains an optional consumer/development tool and is not added as a runtime dependency.

### Changes in 0.5.0

- The payment button marks its status for assistive technology and rejects malformed transaction hashes returned by a wallet.
- EIP-712 signing rebuilds the canonical Ajolopeso schema, checks the connected payer and rejects expired intents before requesting a signature.
- The 0.4.0 release remains archived at <https://ajolopeso.tiweedmaster.chatgpt.site/sdk/v0.4.0/>.

## Browser component

`ajolopeso-pay.js` defines `<ajolopeso-pay>`. In static demo mode, set the token contract, merchant recipient, exact amount, order ID, and an EVM testnet chain ID from the allowlist below. For an API-backed merchant order, set `api-base-url`, `order-id` and `customer-token`; the widget loads and validates the server order, asks the visitor's injected wallet to submit its exact ERC-20 `transfer`, submits the transaction hash to the merchant API and displays the server's pending/confirmed state. While a hash is pending, the widget blocks a second transfer and offers **Check payment status**, which resubmits only the same hash for server verification. If the server cannot verify a sent transaction, the widget preserves and displays its hash and warns the buyer against paying a second time. It never receives a seed phrase or private key. Production checkout still requires production API hosting, configured Base RPC/database/monitoring and launch gates; the widget alone does not enable production payments or establish an AJOP contract.

The browser event is untrusted input. It must not mark an order as paid.

## Hosted merchant API checkout client

`merchant-checkout.js` exports `createMerchantCheckoutClient` for the buyer-facing side of the self-hosted merchant API. The merchant backend creates an order with its private API key, then passes the resulting `orderId` and scoped `customerToken` to the storefront. The browser client can load the authoritative order details and submit a wallet-returned transaction hash; the server remains responsible for chain verification and settlement. It accepts an HTTPS API origin (or loopback HTTP for local development), omits cookies, rejects redirects, and never accepts a merchant API key or signs transactions.

```js
import { createMerchantCheckoutClient } from "@ajolopeso/pay-widget-prototype/merchant-checkout";

const checkout = createMerchantCheckoutClient({
  apiBaseUrl: "https://payments.example/",
  orderId: order.id,
  customerToken: order.customerToken,
});
const details = await checkout.getOrder(); // trust chain/token/amount/recipient from the API
// After the shopper's wallet submits the exact transfer:
const result = await checkout.submitTransaction(transactionHash);
```

This client is a transport helper, not a complete hosted checkout or proof of mainnet readiness. The current API's CORS policy must include the merchant's exact storefront origin. Wallet submission still needs to validate the loaded chain, token, recipient and amount, and the server must confirm the transfer before the merchant fulfills an order. See `server/README.md` for the API runtime and deployment gates.

## Merchant verification

`merchant-verifier.js` exports `verifyAjopPayment` for a merchant server. The merchant must create and store an order first, then pass trusted order data to the verifier. Configure the HTTPS JSON-RPC URL outside source control, and supply storage callbacks that read the order and atomically assign a transaction hash to no more than one order. The workspace verifier accepts only the explicit EVM testnet allowlist below and checks that the RPC chain ID matches the order. The offline intent signatures and hosted merchant API remain Arbitrum Sepolia-only. The browser payment button and wallet PWA support the seven explicit EVM testnet IDs listed here.

The order store should include `id`, `status`, `chainId`, `tokenAddress`, `recipient`, `amountAtomic` as a decimal integer string, and optionally `payer` and ISO `expiresAt`. `claimTxHash` must implement a unique constraint on the lowercase transaction hash and return `true` only when it assigns the hash to this order.

The verifier checks the RPC chain, successful receipt, token contract, zero native value, exact ERC-20 transfer calldata, matching `Transfer` event, optional payer, order expiry, confirmation count, and replay claim. A payment remains pending until the configured confirmation threshold. `orderId` is not encoded in a standard ERC-20 transfer, so the server-side order database is authoritative.

For an explicitly scoped Base Mainnet/native USDC receipt, `verifyAjopBaseUsdcPayment` selects only the production registry entry (Base chain ID 8453 and the configured native USDC contract). The generic `verifyAjopPayment` remains testnet-only by default. The production helper is a local SDK primitive; it does not enable or host a production merchant API, create orders, replace an atomic transaction-hash claim, or make production acceptance ready. A caller must still gate intake separately and provide trusted order data, suitable RPC infrastructure and durable idempotency.

Workspace testnet allowlist for this verifier:

| Network | Chain ID |
|---|---:|
| BNB Smart Chain Testnet | 97 |
| X Layer Testnet | 1952 |
| Polygon Amoy | 80002 |
| Arbitrum Sepolia | 421614 |
| Base Sepolia | 84532 |
| Ethereum Sepolia | 11155111 |
| Arc Testnet | 5042002 |

The verifier requires an HTTPS RPC endpoint supplied by the operator and an order with a testnet token contract deployed on that chain. On Arc Testnet, use the ERC-20 USDC interface at `0x3600000000000000000000000000000000000000` for application transfers (6 decimals); native USDC balances and gas use 18 decimals. These entries do not mean those contracts, order APIs, wallet screens, or production payments are deployed on those networks.

## Offline intent packet and local transport

`payment-intent.js` builds EIP-712 typed data for Arbitrum Sepolia, asks an EVM wallet to sign it, and encodes the signed envelope as an `AJOP1:` transport string. `offline-transport.js` can render that string into a QR image locally, scan a QR with a device camera, write it to an NFC tag, or read it from a tag. The QR code is generated in the browser; the signed packet is not sent to a QR service.

Receiving or decoding this packet only records a `pending` intent. `pending-intent-queue.js` can persist it in the current browser profile's IndexedDB, deduplicated by a SHA-256 digest. It does not synchronize across devices. The browser transport and queue validate envelope shape and expiry but do not recover the signer; the server-side `offline-intent-verifier.js` performs that check. An intent does not prove funds, stop a double spend, broadcast a transfer, or settle an order. After reconnecting, the merchant must verify the signature and independently verify an online token transfer before fulfilling the order. The interface must keep it pending until then. Removing a queue entry only deletes the local copy.

`offline-intent-verifier.js` provides server-side EIP-712 signer recovery, comparison against a trusted merchant order, and a call to the merchant's atomic nonce-claim adapter. The callback receives a Keccak-256 packet digest to support idempotent retries of the same signed packet. It verifies authorization only: its result remains `state: "pending"` and `paymentSettled: false`. The merchant must use durable shared storage with a uniqueness constraint and later verify the actual on-chain transfer with `merchant-verifier.js`.

QR scanning requires camera permission and a browser with `BarcodeDetector`. NFC requires a device/browser with Web NFC support and an explicit user gesture; support varies. If either API is unavailable, the merchant can copy or share the packet string.

### Local pending queue

`pending-intent-queue.js` exports `enqueuePaymentIntent`, `listPendingPaymentIntents`, and `removePendingPaymentIntent`. Pass it a packet string or the result returned by a QR/NFC scan. It stores the packet in IndexedDB on that device, labels it `pending` and `unverified`, and deduplicates identical packets. Queue state is local browser data, not a merchant record. It does not verify the signature or authorize fulfillment; only a server-side signature/order check and confirmed on-chain transfer can do that. Removing a row deletes the local copy only.

```js
import { readPaymentIntentFromNfc } from "./offline-transport.js";
import { enqueuePaymentIntent, listPendingPaymentIntents } from "./pending-intent-queue.js";

const scannedIntent = await readPaymentIntentFromNfc();
await enqueuePaymentIntent(scannedIntent);
const pending = await listPendingPaymentIntents();
```

## Current limits

- `verifyAjopPayment` defaults to the EVM testnets in `evm-testnets.js`; unknown IDs and mainnets are rejected before the RPC is queried. The separate `verifyAjopBaseUsdcPayment` helper is fixed to Base Mainnet/native USDC only.
- Payment-button sends support only the seven EVM testnets listed above; EIP-712 offline intents and hosted merchant API remain Arbitrum Sepolia-only. The wallet PWA supports the seven testnets for local test-token operations. This testnet-only support does not add production payment support or deploy tokens/contracts on other networks.
- No AJOP contract has been deployed, so this is not ready to accept real AJOP payments.
- No database adapter, order API, durable cross-device replay storage, or on-chain settlement adapter for intents is included. The merchant must provide the order store and atomic nonce-claim callback.
- The merchant verifier trusts its configured RPC endpoint and is not an independent chain light client.
- No legal, security, wallet-compatibility, accessibility, or production-readiness review has been completed.
- The offline signature verifier has not been covered by an end-to-end integration run against a real merchant database/RPC adapter.
- The SDK MIT license applies to these software files. The bundled `qrcode-generator` module has a separate MIT notice in `vendor/QRCODE-GENERATOR-LICENSE.md`. AJOP issuance, token allocation, service billing, and any asset sale are separate matters. Token issuance itself does not produce revenue.
