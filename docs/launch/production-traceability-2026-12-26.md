# Ajolopeso production traceability · 2026-12-26

The full deliverable and acceptance status for the continuing production mission is in the [production readiness matrix](production-readiness-matrix-2026-12-26.md).

Responsible owner: José Roberto de la Vega Arvizu. This is a dated status record, not an audit or a promise that a customer has paid.

## Production snapshot

The direct AJOP sale and its token system are deployed on Base Mainnet. Two independent public RPC endpoints returned the same state at common finalized block `75651001`. The launch transaction `0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60` finalized in block `73655947`; the sale activation transaction `0xed592344711cd41f4ba7f11fb487eaef5bfeca668978bdf3a9c75aa07fc3ce21` finalized in block `73656725`.

The complete read-only evidence is in [ajop-production-verification-20261226.json](ajop-production-verification-20261226.json). The current state and operational boundaries are:

| Area | Verified state | Practical meaning |
| --- | --- | --- |
| AJOP token | `0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B`; 18 decimals; maximum 42 trillion; current supply 4.2 trillion | The 10% initial allocation exists. Another 37.8 trillion may be minted by the sale up to the fixed maximum. |
| Initial 5% | 2.1 trillion AJOP at `0xE731C2f3dcd2BDd4A4aD3f48BC56bF52eB3D1c4A` | This is the configured free operator token recipient. It is distinct from the operator address that owns the sale. |
| Team 5% | 2.1 trillion AJOP at vault `0xE84F33B2265f39912516Cc2B7ac8bc73bf70B096`; `released=false` | Release is possible only after total supply reaches the maximum. There is no early release function. |
| Sale | `0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6`; `paused=false`; 100 AJOP per Base USDC | This sale takes only Base native USDC. The buyer must approve USDC to the sale, then call the purchase function. The sale does not accept ETH or USDT. |
| Sale receipts | `totalUsdcReceived=0` | No AJOP purchase has been made through this sale at the observed block. |
| AJOP purchase page | `/comprar-ajop-tareas.html` returned HTTP 200; a read-only quote against Base returned 100 AJOP for 1 USDC | The UI matches the deployed sale address and displays a wallet quote. It currently selects only `window.ethereum`; it has no EIP-6963 picker for multiple injected wallets. The quote check used a synthetic address with zero USDC and did not send a transaction. |
| Proceeds | `0xB368Ea934086E781140d2b6Fc5B8bFD6283A021F` | For each settled sale amount, the code retains 50% permanently, transfers 25% to the development budget and sends 25% to team recipient `0x1C4A9C99a076F8220529DEf1B0b3C128d1538584`. All observed USDC balances and the retained counter are zero. |
| Development governance | Budget `0xda8D8a4E3E2420684488E5560C460aCbc6Edc263`; no proposals; no USDC | The code requires a 1% quorum, 7-day voting, 2-day delay and AJOP collateral of four times the requested amount locked for one year. |
| Merchant API | Public `/readyz` reports production Base/USDC, two healthy RPC checks, `paymentsPaused=false`, and `paymentIntakeOpen=true` | The separate API can accept merchant orders. It still reports `transactionsSent=false`; readiness is not a payment or income. |
| Landing connector | Main Site health reports `configured=false`, `paused=true` | This single-recipient Site connector is separate from the hosted Merchant API. No connector credential was read or changed for this work. |
| Market and receipts | Team-reported capitalization is USD 240,000; no transaction or market-price evidence here | The reported figure is not independently confirmed. There is no verified external sale revenue in this snapshot. |

The deployed token, sale, team vault, budget vault and proceeds vault runtime code hashes matched across both RPCs. The deployed coordinator is `0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D`. Its one-time launch call has already run. The sale owner is the operator address `0x556cA364EA9512fca9E501349630EfF15f16B9a9`; the sale owner can pause or unpause but cannot change the immutable price, token or proceeds destination. The token permits the bound sale to mint only up to the fixed supply maximum. The proceeds vault has no withdrawal or recovery function for the permanently retained half.

## Merchant checkout release

The separately hosted Merchant API Site is public, version 38, built from commit `48b4ddfbde02fe0489dc3beed47042996e123227`. Its buyer page at `/pay/{orderId}` now discovers EIP-6963 wallets and supports the legacy EIP-1193 injection path. Provider labels render as text. The payment flow still performs its existing order, Base chain, payer, USDC, allowance/receipt and duplicate-payment checks.

The Main Site's single-recipient connector setup and release sequence are documented in [the operator handoff](site-production-connector-handoff-2026-12-26.md). It remains `configured=false`, `paused=true`; no secrets were configured or changed.

The public AJOP purchase page also returned HTTP 200. Its published script matched the local source after line-ending normalization. A read-only on-chain quote returned 100 AJOP for 1 USDC; the synthetic payer had no USDC and no allowance. The script requires an exact USDC approval and then a separate purchase transaction. No signature or transaction was requested in this check.

Local validation passed 77/77 Worker tests and the Worker build. The static checkout implementation in this repository passed 20/20 checkout tests. These checks verify code paths with simulated inputs; the read-only quote verifies an on-chain call. They do not demonstrate a buyer transaction, merchant delivery or a payment received by the operator. The live `/readyz` response is healthy, while no valid merchant order was created for this verification.

The public-service-monitor workflow had been checking for paused intake, which contradicted the active production state and caused GitHub Actions run 52013444302 to fail. The workflow now calls the existing monitor with `--expect-active` and names the step accordingly. On 2026-12-26 at 22:18:22 UTC, the local monitor returned `ok` with all 11 service checks true and no RPC failures; 14/14 monitor tests passed. This correction is pushed to branch `codex/merchant-multi-wallet-discovery-20261226`. The GitHub integration returned 403 when opening a pull request, so the main-branch scheduled workflow has not yet run this correction.

## Remaining acceptance work

1. Run a real low-value purchase only after the operator confirms a payer wallet with Base USDC and Base ETH for the sale's exact USDC approval, purchase transaction and fees. The operator's stated authorization does not establish that those balances are present.
2. Reconcile the purchase receipt against the sale event, the buyer's AJOP balance, total supply, USDC allocations and two finalized RPC reads. Record the transaction hash, block, amounts and recipient.
3. Coordinate with Rikudo before changing the Site, then add and test EIP-6963 wallet selection to the AJOP purchase page. Keep the existing Base, exact-approval, quote, transaction-receipt and no-repeat protections.
4. Verify operator recovery and permissions through the operator's own wallet or Ledger session. Public addresses and a finalized contract do not prove current device access.
5. Provision a real merchant only through the operator-controlled service workflow. Keep the merchant API key on the merchant's server, create an order for the exact offer, verify the buyer page, reconcile a receipt and confirm the merchant's actual product or service delivery.
6. The internal offer and support draft is [merchant-offer-and-support-runbook-2026-12-26.md](../operations/merchant-offer-and-support-runbook-2026-12-26.md). Keep the first diagnostic offer at MXN $3,500 + IVA unpublished until its exact scope, tax treatment, support route, delivery process and service cancellation/refund terms are finalized. The stated AJOP bonus equals MXN $1,750 before IVA using the Banxico FIX for the payment date, and must come from the free operator allocation after a confirmed payment. The current service does not automate this bonus; the MXN/USDC amount must be calculated and disclosed before the order, then the AJOP transfer must be independently confirmed. The operator's no-cancellation/no-refund instruction applies only to the AJOP component; service terms remain open.
7. Establish a support owner and response route. Muse's questionnaire and architecture materials are proposals and support content; they do not by themselves create an autonomous deployed support system or an SLA.
8. Update the public landing health only after its separate connector has valid production configuration and a verified end-to-end order. Do not copy the Merchant API's healthy status into the landing connector's status.

No AJOP sale was sent, no Site connector environment variable was changed, no secret was read, and no customer or operator funds were moved during this work.
