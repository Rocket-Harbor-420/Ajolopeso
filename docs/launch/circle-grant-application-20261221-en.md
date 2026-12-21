# Circle Developer Grants — Ajolopeso application draft

Prepared 21 December 2026 · Project lead José Roberto de la Vega Arvizu

Status: draft for the official application portal. No application has been submitted, no terms accepted, and no funding awarded. The portal showed Cohort 2 as open on 21 December. Confirm availability and requirements again at submission.

## Project

Ajolopeso builds tools for merchants and developers to match USDC payments to orders, inspect receipts, and avoid duplicate credit. The published Base service has a scoped pilot mechanism and keeps general payment intake paused. A finalized commercial payment and independent operator recovery remain acceptance requirements. AJOP token issuance is a separate workstream.

## Product evidence

- [Project repository](https://github.com/Rocket-Harbor-420/Ajolopeso)
- [Published merchant API](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/) and [readiness endpoint](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz)
- [Arc Lab](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/arc-usdc-lab.html)
- [Arc mainnet receipt review](../arc-mainnet-order-review.md) and [Arc testnet review](../arc-testnet-order-review.md)
- [CCTP fee quote implementation](../../sdk/cctp-fee-quote.js) and [quote command](../../scripts/quote-cctp-usdc-fees.mjs)

The CCTP demonstration queried Circle's public Iris fee endpoint. It did not bridge funds. The Arc receipt review used a public third-party transaction and does not establish Ajolopeso revenue. Arc commercial acceptance still requires a real authorized pilot and reconciliation.

## Proposed request

USD 15,000 equivalent in USDC for an eight-week Arc commercial pilot, subject to Circle's eligibility review and mutually agreed milestones. Budget figures are planning estimates. No funding or customer commitments are claimed.

| Milestone | Weeks | Proposed USD | Acceptance |
|---|---:|---:|---|
| Arc integration design | 1–2 | 3,000 | Document network, assets, fees and finality; reproduce the Arc adapter on testnet. |
| Checkout and reconciliation | 3–4 | 4,500 | Demonstrate authenticated order-to-receipt matching, duplicate prevention and two-provider checks. |
| Operations and security | 5–6 | 4,000 | Document pause, monitoring, recovery and incident procedures; review production prerequisites. |
| Merchant pilots and handover | 7–8 | 3,500 | Offer onboarding to up to two interested merchants and report measured results, with real payments recorded only if authorized and settled. |

## Circle and Arc alignment

USDC is the proposed settlement asset and Arc the intended settlement network for this pilot. The Base route remains independent. Agree on the specific Circle Developer Platform integrations with the technical reviewers in the first milestone. Managed custody and Circle Wallets are outside the current implementation. Network fees and any third-party charges must be reviewed before activation.

## Measurement and risks

Measure onboarding time, successful reconciliations, duplicate rejection, payment exceptions and support requests. Merchant participation depends on independent acceptance. Public RPC availability, fees, finality, operational access and security review may affect delivery. No forecast of revenue or token price is presented as guaranteed.

## Submission checklist

Provide the legal entity and incorporation details, team details requested by the form, conflict-of-interest declaration, and any required screening through the official portal. Confirm who controls the Questbook account and its recovery. Review the actual terms, permitted disclosures and milestone obligations before submitting. Keep grant receipts and restrictions separate from commercial revenue.

Official program [Circle Developer Grants](https://www.circle.com/grant) · [Questbook portal](https://circle.questbook.app/).