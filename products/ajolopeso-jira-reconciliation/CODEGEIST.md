# Ajolopeso Payment Review for Jira

Category: Apps for Business Teams

Creator: José Roberto de la Vega Arvizu

## Elevator pitch

Review Base USDC payment evidence directly in a Jira issue, with a reproducible check against two independent public RPC providers.

## Project description

Support and finance teams often receive a transaction hash without the context needed to compare it with an expected order. Ajolopeso Payment Review adds a Jira issue panel where an authorized user can enter an order reference, recipient, exact USDC amount in atomic units and transaction hash. The backend checks the native USDC transfer on Base against two public providers, including the successful receipt, canonical block and finalized head. A user can explicitly save the checked evidence to the issue. The backend repeats verification before saving.

The panel makes the transaction and review context available to the issue's readers. It does not move funds, establish customer identity, prevent reuse across issues or authorize fulfillment. A production merchant system must separately authorize orders and enforce unique payment claims.

## How we built it

The app uses Forge UI Kit for the Jira issue panel, a Forge resolver for server-side verification, and Jira issue properties accessed as the current user. The manifest declares Jira read/write scopes and outbound access to the two public RPC hosts. The verifier has offline tests for malformed input, wrong networks, failed or unfinalized receipts, ambiguous transfers and provider disagreement.

## Demo narration and shots

1. 0:00–0:25. Open a Jira issue and explain why support needs a payment reference and order context.
2. 0:25–1:10. Open the Ajolopeso panel. Enter the values in `scripts/demo-public-input.json`. The amount is in atomic units. The public transfer is illustrative and is not an Ajolopeso sale.
3. 1:10–1:45. Verify the transfer and show its block and hash. Save the evidence, reload the issue and show the saved record.
4. 1:45–2:15. Change the amount by one atomic unit and show the rejection. Explain that the check cannot establish order ownership or prevent reuse across issues.
5. 2:15–2:35. Show the installation instructions and credit José Roberto de la Vega Arvizu. Close with the next step for reviewers.

Record actual Jira footage after installation. Publish the original video on YouTube with public visibility and provide its URL in Devpost. The command-line check is useful for preparation and does not replace the required footage.

## Reviewer setup

Install the shared Forge app from the installation link supplied in the Devpost entry on a Jira Cloud site where you have installation rights. Open an issue, find the Ajolopeso payment review panel, and use the public example in `scripts/demo-public-input.json`. Select Verify transfer, then Save evidence to this issue. The saved property is visible to users with access to the issue. See `README.md` for permissions and limitations.

## Submission fields

- Title: Ajolopeso Payment Review for Jira
- Category: Apps for Business Teams
- Repository: https://github.com/Rocket-Harbor-420/Ajolopeso/tree/review/jira-payment-review/products/ajolopeso-jira-reconciliation
- Installation link: generated in the Forge developer console after production deployment and sharing configuration
- Public YouTube video: add after recording the installed Jira app and publishing the video
- Bonus prizes: none selected for the current implementation

## Official requirements

The [Codegeist rules](https://codegeist2026.devpost.com/rules) require a functioning Forge integration, installation access, English materials and a public YouTube demonstration. The deadline is 22 December 2026 at 12:00 Pacific. The entrant retains IP and grants a non-exclusive judging license. The rules also permit promotional use of contributors' names, likenesses, voices and images for the event and three years afterward, and include liability and arbitration provisions. Review the complete rules and incorporated Devpost terms before submission.
