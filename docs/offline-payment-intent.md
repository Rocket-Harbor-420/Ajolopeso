# Offline payment intent: protocol sketch

**Status:** EIP-712 construction, wallet-signing request, transport serialization, local QR/NFC transport, an IndexedDB queue, and a server-side signature/order verifier are implemented as prototype modules in `sdk/`. Each merchant must provide trusted order storage and an atomic nonce-claim adapter. Payment settlement remains separate and must still be verified on-chain; no token is deployed.

An offline message is a signed request, not payment or proof of funds. Its consumer must display `pending` until the payer reconnects, broadcasts the ERC-20 transfer, and the merchant verifies a successful receipt on Arbitrum Sepolia (chain ID 421614).

## Signed fields

Use EIP-712 with domain `AjolopesoPaymentIntent`, version `1`, chain ID `421614`, and `verifyingContract` set to the AJOP token contract address. The `PaymentIntent` structure contains:

| Field | Type | Requirement |
|---|---|---|
| `payer` | `address` | Wallet that signs the intent |
| `recipient` | `address` | Merchant payment address |
| `amount` | `uint256` | AJOP base units, greater than zero |
| `orderNonce` | `uint256` | Unique per merchant order |
| `expiresAt` | `uint64` | Unix time after which the intent must be rejected |
| `orderHash` | `bytes32` | Hash of the merchant's canonical order reference |

The transport packet carries `version`, `type`, `state: pending`, `chainId`, `token`, the typed data, and `signature`. The prototype encodes it as an `AJOP1:` Base64URL string. `sdk/offline-transport.js` locally renders/scans QR and reads/writes NFC where the browser supports those APIs. `sdk/pending-intent-queue.js` stores received packets in the browser's IndexedDB and lists them as `pending`; the packet hash is used only as a local deduplication ID. Queueing and decoding validate packet structure and expiry but do not recover or verify the signer. The queue is local to one browser profile/device and is not synchronized or backed up.

`sdk/offline-intent-verifier.js` decodes the packet, recovers the EIP-712 signer with `viem`, compares chain, token, recipient, amount, order nonce, order hash, optional payer, and expiry to a server-created order, and calls a merchant-provided atomic nonce claim. The callback receives an `intentDigest` (Keccak-256 of the transport payload) so it can make retries of the same packet idempotent while rejecting a different packet that reuses the nonce. The claim must use durable shared storage with uniqueness constraints; an in-memory set is not suitable for production. A successful result means only `signatureVerified: true`, `state: pending`, and `paymentSettled: false`.

Before fulfillment, a merchant must verify the intent with this module and independently verify the eventual on-chain transfer through `sdk/merchant-verifier.js`. The offline verifier does not reserve funds and cannot prove balance, prevent the payer from spending elsewhere, or make an offline transfer final. Removing a queue item only deletes the local copy and must never be treated as a payment result. Production use still requires adapter-specific integration tests, security review, recovery/expiry operations, rate limits, and a deployed token address.
