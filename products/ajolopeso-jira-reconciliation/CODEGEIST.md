# Codegeist 2026 submission material

Proposed title: Ajolopeso Payment Review for Jira

Category: Apps for Business Teams

## Description

Finance and support teams often receive a transaction hash without enough context to tell whether it matches an expected order. Ajolopeso Payment Review adds a Jira issue panel for checking a Base native USDC transfer against an order reference, recipient and exact amount. Two independent public RPC endpoints must agree on the canonical finalized receipt. An authorized Jira user can save the checked evidence to the issue. The panel does not move funds or authorize fulfillment.

The app is designed to make payment evidence easier to review within an existing support workflow. A matching transfer does not prove customer identity or prevent reuse on another issue. Production fulfillment needs a separate unique-claim and order-authorization system.

## Demonstration script

1. Show the Jira issue and open the Ajolopeso panel. Explain the expected order and the USDC atomic unit.
2. Enter a public example transaction, recipient and amount. Verify and show the finalized block and transaction hash.
3. Save the evidence, reload the issue and show the persisted record.
4. Change the amount and demonstrate that verification fails. Explain the limits of the check and the lack of fund movement.
5. Show the installation instructions and identify the project creator. Use original narration and footage from the deployed app.

## Submission status

Local verifier tests pass and a public finalized receipt was checked against two RPC providers. This does not establish that the Forge app is installed. App registration, Forge lint and deployment, installation on a development Jira site, an actual panel demonstration, public YouTube video and judge installation link remain pending. No Devpost entry was submitted.

The [official rules](https://codegeist2026.devpost.com/rules) require an original work, English materials or translations, an installable Forge app and a public demonstration video. Submission retains ownership with a non-exclusive judging license and grants promotional use of participant identity and materials for the event and three years afterward. Review the complete terms, eligibility and arbitration provisions before accepting. The submission deadline is 22 December 2026 at noon Pacific.
