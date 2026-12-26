# Ajolopeso Merchant Toolkit

**Owner and product attribution:** José Roberto de la Vega Arvizu

**State:** the hosted Ajolopeso Merchant API production candidate is live on Base/USDC and accepts merchant orders. The repository's static toolkit, panel and connectors remain separate source artifacts and are not the code bundle currently served by that API.

## Hosted service snapshot · 2026-12-26

- The public [Merchant API readiness endpoint](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz) reported `paymentMode=production`, Base (`chainId=8453`), native USDC, healthy D1 schemas and payment controls, two healthy RPC endpoints, `paymentsPaused=false`, and `paymentIntakeOpen=true`.
- The same response reported `transactionsSent=false`. The checkout page route returned HTTP 200 and contains the Spanish/English EIP-6963 wallet picker with legacy EIP-1193 fallback. Fetching the page shell does not prove a valid merchant order or a completed buyer payment.
- The production Site is version 38, built from source commit `48b4ddfbde02fe0489dc3beed47042996e123227`. Its hosted checkout is served at `/pay/{orderId}`. A merchant still needs an operator-provisioned API key; there is no public self-service merchant signup.
- The main Ajolopeso landing Site has a separate single-recipient connector. Its latest public health response reports `configured=false` and `paused=true`; that endpoint is not the Merchant API and is not used by this hosted buyer checkout.
- No live customer transaction or commercial receipt is established by these health and route checks. Keep sales, receipts, refunds and revenue at zero until a real Base transaction is independently reconciled.

## Included now

- The repository's static Base/USDC checkout supports an order-scoped customer token, verified order details, Base mainnet and native USDC checks, an EIP-6963 multi-wallet picker with EIP-1193 fallback, a QR/link to open the same scoped checkout on another device, and transaction-hash submission. This source checkout is not the separately hosted Worker checkout documented above.
- If Base is unknown to the buyer's wallet, the checkout requests adding Base Mainnet, then verifies `eth_chainId` is 8453 before continuing. If the buyer rejects or the wallet remains on another chain, no payment request is sent. Network metadata follows [Base's network information](https://docs.base.org/base-chain/network-information); its public RPC is rate-limited and not intended as production backend infrastructure.
- The checkout supports Spanish and English, follows the browser language by default, and lets the buyer switch language without reloading or dropping the order-scoped access token.
- During Base production reconciliation, the checkout gives a distinct bilingual status when the two RPCs disagree and tells the buyer not to submit a second transfer; confirmation-count and Base-finality states also remain pending without asking for another payment.
- Before requesting a wallet signature, the checkout estimates the transaction gas and current `eth_gasPrice` through the buyer's wallet provider and displays an approximate fee in ETH. The wallet remains authoritative for its final fee; the estimate may change and is not a fee cap.
- A local merchant panel for key-to-session login, order creation, cancellation of pending orders without a submitted transaction, paginated order review and CSV download. The API key is exchanged for a short-lived `Secure; HttpOnly; SameSite=Strict` session cookie and is not stored in browser storage. Cookie-authenticated writes reject cross-origin requests.
- The login screen explains that a merchant administrator must provision the API key and that the dashboard cannot create merchant accounts. The hosted production candidate also requires operator provisioning; its status is documented in the hosted service snapshot above. This local panel has not been deployed with the production API.
- Local least-privilege access for named API credentials: owner, operator, finance and viewer. Browser sessions retain the credential's role; the server enforces permissions and the dashboard displays the role and hides unavailable actions. Key add/list/revoke is managed from a trusted CLI; hashes and metadata-only audit records are stored, and key revocation invalidates its sessions.
- Local authenticated API routes and panel controls for webhook endpoint listing/deactivation, paginated delivery history and manual retry of dead deliveries. The responses omit endpoint paths, signing material and payloads; UI actions warn that retries can repeat events and in-flight requests may finish after deactivation.
- Local API refund reservations and on-chain verification for a separate merchant-sent ERC-20 transfer to the actual payer. Active reservations plus confirmed refunds are bounded by the confirmed order amount; pending intents expire after 30 minutes if no transaction hash is submitted. The API records the transaction sender but does not verify who controls that wallet, sign or send the transfer. The panel now creates intents, requests the wallet transfer, displays history, retries verification for a submitted hash and cancels an unsubmitted reservation; this flow has not been tested in a real browser/provider.
- Merchant order listing and CSV export accept optional `status`, exact `orderId`, `from` and exclusive `to` UTC timestamps. Dashboard calendar dates are converted to UTC day boundaries; filters apply to both the table and its CSV export.
- An API verifier for direct ERC-20 transfers to the merchant's configured recipient. It checks network ID, transaction calldata, successful receipt, matching `Transfer` event, amount, payer where configured, confirmations and one-time transaction claim.
- Explicit, disabled-by-default Base production configuration, restricted to native USDC, with two HTTPS RPC endpoints on different origins; the verifier checks both and fails closed on provider outage or receipt/block disagreement.
- Merchant API order-list JSON and CSV export, with API-key authentication and bounded pagination.
- Static checkout layout with responsive sizing, keyboard focus, clear payment states and no customer private-key handling.
- A framework-neutral Node.js server adapter at `connectors/node-checkout.mjs` for creating an idempotent Base Mainnet/native USDC order and returning its scoped buyer checkout URL. It rejects testnet, wrong-token, and non-production orders and returns no buyer payment URL for an order that is no longer pending. It is a building block for custom commerce backends; no platform plugin is included or claimed tested.
- TypeScript declarations alongside the Node adapter, webhook verifier and PostgreSQL webhook consumer describe the trusted integration inputs, scoped checkout result and confirmed-event/outbox result. The declarations passed a strict TypeScript consumer smoke check; the connectors remain local reference code and are not deployed.
- A Node webhook verifier at `connectors/webhook-verifier.mjs` for the signed `order.confirmed` event. It validates the HMAC over raw bytes, timestamp window, event headers, and confirmed-payment fields before returning the parsed event.
- A PostgreSQL reference consumer at `connectors/reference-webhook-consumer.mjs` with the example schema in `connectors/reference-webhook-schema.sql`. It records each signed event once and queues at most one fulfillment item per order in one DB transaction; it does not deliver the external product itself.
- A local Node CLI at `cli/ajopeso.mjs` for explicitly scoped merchant provisioning (`testnet` or gated `production`), creating valueless testnet orders or Base Mainnet/native USDC orders with a stable idempotency key, listing bounded merchant orders, and reviewing webhook endpoints/delivery states. Provisioning validates chain/token/recipient/exact HTTPS origins and stores only the API-key hash; a new key is printed once. Database/API credentials come from process environment. List output omits customer tokens and payer addresses. Creating an order prints a scoped buyer URL, which must be delivered only to its intended buyer and kept out of logs. The CLI is a local tool, not evidence that a production API exists.

## Local setup

1. Configure `checkout-config.js` with the merchant API's HTTPS origin before hosting the static files.
2. Create a merchant on the API with its exact recipient address and allow the checkout's browser origin in `allowed_origins`.
3. Create an order from the merchant server using `POST /v1/merchant/orders` and an `Idempotency-Key`.
4. Give the buyer a URL with only the order ID and scoped customer token in the URL fragment: `#orderId=<uuid>&token=<scoped-token>`. The page removes the fragment after reading it.
5. Keep the merchant API key on the merchant's server. Never put it in `checkout-config.js`, HTML, JavaScript, a browser local-storage value or a public repository.
6. For a Node commerce backend, call `createAjolopesoCheckout` from `connectors/node-checkout.mjs` only after the platform has finalized the payable amount. Use integer token base units, and derive a stable idempotency key from the platform order ID (without customer data). Persist the returned order ID and checkout URL against that commerce order. Return the URL through the store's normal secure checkout flow. Never log the API key or customer token.
7. For webhooks, preserve the exact raw request bytes and pass them to `verifyAjolopesoWebhook` from `connectors/webhook-verifier.mjs` along with the configured endpoint secret and request headers. A valid HMAC proves origin/integrity only; the merchant must still apply the event once using a database uniqueness constraint on the delivery `id` and idempotent fulfillment in the same transaction. Return 2xx only after that transaction commits. Do not fulfill from a browser redirect or unverified client callback.
8. As a PostgreSQL starting point, review/apply `connectors/reference-webhook-schema.sql` through the merchant's migration process and call `consumeAjolopesoWebhook` from `connectors/reference-webhook-consumer.mjs`. It atomically records a verified receipt and one outbox row per order. A separate merchant worker must deliver that outbox to its product system idempotently and record completion; do not treat “queued” as product delivery.

For a local testnet rehearsal, provision a sandbox merchant with `merchant provision --environment testnet`, an explicitly supported test chain ID, a test token address, the intended recipient, and exact HTTPS checkout origins. Supply `--token-symbol` and `--token-decimals`; these are merchant-entered display metadata, not proof of token identity or value. Use `order create --environment testnet` only against an API configured for that test chain, then open the scoped buyer link in a wallet already set to the same test network. Never fund a test order with a mainnet asset. This command writes to the configured database and prints a one-time API key during provisioning, so run it only in a controlled local/staging environment and store the key in the operator's approved secret store. This repository does not provide a hosted testnet service.

For a standalone deployment built from this repository, Base production must explicitly enable `PAYMENT_MODE=production` and `PRODUCTION_PAYMENTS_ENABLED=true`, configure two Base RPC endpoints on distinct HTTPS origins, establish that they are operationally independent, and set an explicit confirmation count. The verifier queries both providers and uses the lower observed latest/finalized heights; receipt or canonical block disagreement remains pending. Production intake defaults to paused; explicitly set `PAYMENTS_PAUSED=false` only after the launch gates are satisfied. The native USDC token address and six decimals are supplied by the production network registry. Testnet is the default for this standalone source configuration; this does not describe the separately hosted service above.

## Current product limits

- The production checkout handles only native USDC on Base mainnet. A separate sandbox checkout can pay a merchant-configured ERC-20 token on supported testnets after the merchant records symbol/decimals; it prominently marks the token as valueless testnet and requires the payer to switch networks manually. Testnet display metadata is not proof of token authenticity. Polygon mainnet, other production EVM networks, Cosmos/ATOM, wallet-connect modal fallback and commerce-platform plugins are not supported.
- The API's direct-transfer path does not call `BaseUsdcInvoiceRouter`. The optional router path requires a verified deployment, pinned runtime hash, configured treasury and an invoice manager. The Node connector can request a router order and return an unsigned registration call. The manager reviews and submits that call separately. The buyer checkout becomes payable after the invoice is registered and the router is unpaused.
- The local toolkit does not provision hosting, databases, merchant records or webhook endpoints. Check each deployed environment separately. A local signed outbox/worker emits only `order.confirmed`; it has not been deployed or configured for a merchant. The static dashboard must be served on the same HTTPS origin as the API; the reverse proxy must rate-limit login and API calls. Server-side browser sessions can be revoked individually or all at once, with an audit record. An owner can now issue and revoke named staff keys in the dashboard; the key is shown once, and the API stores only its hash. Staff credentials do not verify human identity or provide SSO. Rotating the owner's primary API key remains a CLI operation.
- The repository implementation has a global environment-controlled pause: new order creation is rejected, and existing checkout pages hide transfer controls while paused. Existing orders remain valid unless the merchant cancels them individually. Transfers already broadcast can still be reconciled; a software pause cannot stop an on-chain transaction already sent. The deployed Merchant API reports its own current state in the hosted service snapshot above.
- Refund transfers are separate, irreversible wallet transactions; the API never initiates or reverses them. Repository refund endpoints reserve amounts and reconcile matching receipts. No live refund has been exercised.
- The hosted API is accepting production orders, but no real customer transaction has been reconciled in the evidence above. Do not describe the complete merchant toolkit, platform integrations, product fulfillment, support SLA, refund handling or independent security audit as complete without separate evidence.
- The Node adapter is a local reference connector. It has mock-API coverage but has not been installed into WooCommerce, Shopify, or a live merchant backend; it does not provide platform order callbacks, webhook fulfillment, refunds, tax/shipping mapping, or a user interface. Each platform needs its own integration and staging rehearsal.
- The CLI is a local reference utility. Order creation through the Node connector is limited to Base Mainnet/native USDC, with direct or optional router payment; it can provision testnet merchants with explicit token display metadata, list orders, review webhooks, and manage scoped staff access keys. It does not execute refunds or deploy a service. The server's testnet API remains a separate sandbox and must not be described as mainnet checkout.

## Support material

- [`SUPPORT.md`](./SUPPORT.md) gives buyers and merchants a bilingual quick guide for payment states, mismatches, refunds, privacy and the current contact limitation.
- Internal incident steps and proposed response targets are in [`docs/operations/merchant-support-and-incident-runbook-2026-12-12.md`](../../docs/operations/merchant-support-and-incident-runbook-2026-12-12.md). They are internal targets, not a public SLA.

## Next merchant-facing work

1. Validate owner-only staff key issuance/revocation and the access-key/session security audit history in a deployed merchant environment.
2. Exercise the local outbox/worker and dashboard webhook controls against merchant staging.
3. Test the dashboard refund flow in supported browsers/wallets and rehearse it against staging, including failed, delayed and partially refunded orders.
4. Add API onboarding and clear sandbox/live indicators; primary owner-key rotation remains an operator-controlled CLI action.
5. Add WCAG-oriented accessibility review and usability sessions with nontechnical merchants.
6. Add network adapters and connectors only after each has its own verified token list, tests, monitoring, recovery and support guide.
7. Use the Node connector as the server-side seam for the first commerce-platform adapter; add platform-specific status callbacks and webhook fulfillment after a staging store and acceptance criteria are available.

## Tests

The shared SDK tests include pure checkout transfer encoding and token amount formatting tests. `npm run test:checkout` covers the bilingual language selection, translated checkout states, gas estimate, Base network switch/add-and-verify path, and fee formatting with simulated inputs/providers. `npm run test:merchant-connector` checks the Node connector request shape, Base Mainnet/native USDC enforcement, no buyer payment URL for non-pending orders, webhook signature/timestamp validation, PostgreSQL receipt/outbox deduplication, safe API errors, and input validation with mocks and PGlite. The server suite also applies the PostgreSQL schema/migrations in PGlite and drives order creation, simulated testnet receipt verification, persisted settlement, and CSV export through the API; it also verifies that a transaction hash already settled for one order cannot be claimed by another. These local checks do not prove a live Base transaction, live wallet behavior, platform installation, webhook endpoint deployment, merchant product delivery, or an independently audited deployment.

`npm run test:merchant-dashboard` runs a dashboard smoke test for API outage feedback, invalid-key feedback, and clearing the submitted API key. It is not a browser compatibility or full checkout test.

`npm run test:merchant-cli` covers explicit testnet provisioning, production provisioning gates, one-time key issuance/hash storage, testnet/mainnet order environment checks, order idempotency, bounded sanitized listing, webhook-delivery review, HTTPS checks, parameter validation and non-followed redirects with mock DB/API dependencies. `npm run merchant:cli -- help` shows commands. Provisioning requires `DATABASE_URL` in the operator-controlled process environment and explicit `--environment`; production also requires `PAYMENT_MODE=production` and `PRODUCTION_PAYMENTS_ENABLED=true`. API operations require `AJOLPESO_API_ORIGIN` and `AJOLPESO_MERCHANT_API_KEY`; order creation also needs `AJOLPESO_CHECKOUT_ORIGIN`. Never put secrets in shell history or CLI arguments.

### Optional Base invoice router

The production connector accepts `paymentMethod: "base-invoice-router"`, an
`expectedPayer`, and pinned `routerAddress` and `routerTreasury` addresses.
Use the verified deployment and its immutable treasury. The merchant recipient
must equal that treasury. The API must have the verified runtime hash configured.

The treasury cannot be changed in place. Select a recoverable operator-controlled
treasury before deployment. The invoice manager can be rotated while payments
are paused. The current manager calls `proposeInvoiceManager(next)`, then the
nominee calls `acceptInvoiceManager()` from its own account. Verify the new
`invoiceManager()` and cleared `pendingInvoiceManager()` on Base before resuming.
Resuming with an outstanding nomination cancels it. Losing access to the current
manager before rotation requires a new deployment, so use a recoverable
operator-controlled account for that role. Record both transactions and update
the operational role register after rotation.

The CLI accepts the same options on `order create --environment production`
through `--payment-method base-invoice-router --expected-payer <address>
--router-address <address> --router-treasury <address>`. Provide the usual
amount and idempotency key. A pending order includes `managerRegistration`
with the unsigned createInvoice call. The authorized manager must review and
submit it on Base. Check registration and the contract pause state before
sharing the buyer link. A replay may refer to an already registered invoice,
so check its state before submitting again. The output contains a buyer bearer
link and should be handled securely. The CLI never signs or broadcasts.
