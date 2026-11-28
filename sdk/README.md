# Ajolopeso payment SDK prototype

**Release:** 0.5.0 · **License:** MIT · **Status:** experimental preview for Arbitrum Sepolia.

The versioned browser modules are published at <https://ajolopeso.tiweedmaster.chatgpt.site/sdk/>. The current release is a prototype and is not yet published to npm. The SDK page includes copy-paste integration and a local QR/NFC transport screen.

### Changes in 0.5.0

- The payment button marks its status for assistive technology and rejects malformed transaction hashes returned by a wallet.
- EIP-712 signing rebuilds the canonical Ajolopeso schema, checks the connected payer and rejects expired intents before requesting a signature.
- The 0.4.0 release remains archived at <https://ajolopeso.tiweedmaster.chatgpt.site/sdk/v0.4.0/>.

## Browser component

`ajolopeso-pay.js` defines `<ajolopeso-pay>`. Set the token contract, merchant recipient, exact amount, order ID, and Arbitrum Sepolia chain ID. The component asks the visitor's injected wallet to submit an ERC-20 `transfer` and emits `ajolopeso:payment-submitted` with the transaction hash. It never receives a seed phrase or private key.

The browser event is untrusted input. It must not mark an order as paid.

## Merchant verification

`merchant-verifier.js` exports `verifyAjopPayment` for a merchant server. The merchant must create and store an order first, then pass trusted order data to the verifier. Configure the HTTPS JSON-RPC URL outside source control, and supply storage callbacks that read the order and atomically assign a transaction hash to no more than one order.

The order store should include `id`, `status`, `chainId` (`421614`), `tokenAddress`, `recipient`, `amountAtomic` as a decimal integer string, and optionally `payer` and ISO `expiresAt`. `claimTxHash` must implement a unique constraint on the lowercase transaction hash and return `true` only when it assigns the hash to this order.

The verifier checks the RPC chain, successful receipt, token contract, zero native value, exact ERC-20 transfer calldata, matching `Transfer` event, optional payer, order expiry, confirmation count, and replay claim. A payment remains pending until the configured confirmation threshold. `orderId` is not encoded in a standard ERC-20 transfer, so the server-side order database is authoritative.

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

- Arbitrum Sepolia only; chain ID is enforced as `421614`.
- No AJOP contract has been deployed, so this is not ready to accept real AJOP payments.
- No database adapter, order API, durable cross-device replay storage, or on-chain settlement adapter for intents is included. The merchant must provide the order store and atomic nonce-claim callback.
- The merchant verifier trusts its configured RPC endpoint and is not an independent chain light client.
- No legal, security, wallet-compatibility, accessibility, or production-readiness review has been completed.
- The offline signature verifier has not been covered by an end-to-end integration run against a real merchant database/RPC adapter.
- The SDK MIT license applies to these software files. The bundled `qrcode-generator` module has a separate MIT notice in `vendor/QRCODE-GENERATOR-LICENSE.md`. AJOP issuance, token allocation, service billing, and any asset sale are separate matters. Token issuance itself does not produce revenue.
