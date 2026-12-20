# Ajolopeso · CoinMarketCap preview application packet

Prepared 20 December 2026. **Draft for the project representative. No application has been submitted.** This packet describes the current public product and separately identifies proposed AJOP functionality. It is not evidence of a listed asset.

## Form fields

| Field | Proposed entry and evidence |
| --- | --- |
| Request | [New Listing — Add cryptoasset](https://support.coinmarketcap.com/hc/en-us/requests/new?ticket_form_id=360000493112), preview/untracked evaluation. CMC determines the outcome. |
| Subject | Ajolopeso - AJOP - Add cryptoasset |
| Project name / ticker | Ajolopeso / AJOP |
| Contact email | `harboristhelaw@outlook.com` appears in the [official site's contact links](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/). Representative should confirm it is the address to use for CMC correspondence. |
| Relationship | José Roberto de la Vega Arvizu, project creator, as identified in the site's structured data. The person submitting must state their own actual relationship and accept the declarations. |
| Project launch date | **Candidate evidence date: 28 November 2026.** The [source publication commit](https://github.com/Rocket-Harbor-420/Ajolopeso/commit/b73a6c784ae3c7824b7d95df1d4326831f63feca) is dated 00:04:37 UTC and the [repository record](https://api.github.com/repos/Rocket-Harbor-420/Ajolopeso) gives creation at 00:06:08 UTC. This proves a documented development/publication milestone. The representative must confirm whether it is the project launch date for CMC; it does not prove token issuance or the first public launch. |
| Country | Mexico is the operator's stated operating location. Confirm the country of origin requested by CMC before submission. |
| Website / source | [Project website](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) / [public source repository](https://github.com/Rocket-Harbor-420/Ajolopeso). |
| Logo | [Public 200 × 200 PNG](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/brand/ajolopeso-cmc-200.png). Recheck HTTP status and dimensions before use. |
| Social | [Creator's LinkedIn profile](https://mx.linkedin.com/in/jose-roberto-de-la-vega-arvizu-8aab44217) publicly links the project site and describes the experimental project. [Creator's X profile](https://x.com/GodHarborx) is linked by the website as the creator's account. An official project-owned X account has not been independently confirmed. Do not label the creator's account as a project account without confirmation. |
| Contract / platform | `NA` / `Not applicable` only for a preview request while no production token exists. The [public health endpoint](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/api/v1/health) reports `tokenContract=not-deployed`. Base is a proposed deployment network. Recheck before submitting. |
| Supply | Operator-defined absolute maximum of 42,000,000,000,000 AJOP. Circulating supply is proposed as 0 while no production token has been issued. Verify all networks before entering it. Total supply, release schedule and allocation must be refreshed from the approved contract and chain after deployment. |
| Traction | Public website, source repository and testnet payment-order API are verifiable. The separate merchant API published OpenAPI 0.15.0, but `/readyz` returned 503 on 20 December at 11:14 UTC with one of two RPCs healthy and payment intake paused. No token trading volume, market capitalization, users or fundraising totals are claimed here. A repeat check on 20 December at approximately 11:19 UTC returned HTTP 503, with one of two RPC endpoints healthy and payment intake paused. The merchant pilot is not an AJOP market. |
| Terms and privacy | Read the current [methodology](https://coinmarketcap.com/methodology/) and form declarations. The authorized representative must accept truthfully. No paid priority service selected. |

**One-liner:** Ajolopeso is developing EVM payment tools for merchants, with payment orders, reconciliation and a proposed AJOP asset.

**Categories:** Payments and EVM ecosystem, subject to the choices offered by the form. Do not select stablecoin solely because the sale is denominated in USDC.

## Detailed project description (English)

Ajolopeso is a payments technology project created by José Roberto de la Vega Arvizu. It is developing tools for merchants and developers who want to create payment orders, inspect their status and reconcile transfers on Ethereum Virtual Machine networks. The project brings together a public website, integration documentation, software components and a merchant workflow. AJOP is the proposed project asset. The production token has not been deployed, and its market status should be evaluated after the approved deployment and any genuine trading activity can be verified.

The merchant workflow addresses a practical problem in digital payments. A transfer alone does not identify which order a merchant should mark as paid. An integration needs to associate the payment with an order, check the network and asset, identify the recipient and amount, and determine whether the transaction has the required confirmation status. Ajolopeso's components are designed to make those checks visible to the merchant and to support reconciliation when a checkout is interrupted or a payment is uncertain.

The public site provides product information and links to demonstrations and supporting material. The public API reports testnet order capabilities across several EVM test networks. A separate Base and USDC merchant service implements a controlled pilot workflow with its own operational controls. Its readiness endpoint reported a degraded RPC check and paused payment intake at the time of review. Availability of a documentation endpoint does not establish that a payment has settled. Commercial operation, pilot settlement and token issuance are distinct events and should be documented independently.

The project publishes source code covering payment routing, checkout components and experimental token contracts. The proposed AJOP design uses an absolute supply limit of 42 trillion tokens and a candidate purchase rate of 100 AJOP per USDC. These are design parameters for a proposed sale. They do not establish a market price, circulating supply, guaranteed value or a deployed token. The operator is reviewing the allocation of buyer and liquidity inventory, treasury treatment and governance parameters before production deployment. The candidate in PR 91 proposes 72% of maximum supply for public buyers, 18% for liquidity, 5% for the operator and 5% for the team if the public distribution completes without DAO purchases. It accepts Base USDC only. These allocations and the candidate governance settings are not approved production parameters. DAO purchases can change the final allocation.

The candidate design separates an initial operator allocation from a team allocation whose release depends on completion of distribution. Under the PR 91 candidate, public purchases allocate USDC 50% to treasury, 25% to liquidity and 25% to a development budget. One AJOP for liquidity is issued per four AJOP purchased by the public, within the absolute cap. A separately approved DAO budget purchase sends 100% of its USDC to treasury and issues AJOP to the designated recipient. DAO purchases consume remaining supply and can change final allocations. The candidate uses proposal-specific locks of 365 days without rewards or reuse of voting capacity. Seven days of voting, two days of delay and zero additional supply quorum are test parameters pending operator approval. The retained treasury has no withdrawal function in the candidate. These mechanisms remain subject to approval and production verification. The project does not claim a guaranteed exchange listing, a redemption right or a fixed secondary-market price.

Ajolopeso's development priorities include improving merchant integration, testing payment reconciliation and documenting operational controls. Any future exchange markets, liquidity positions or circulating-supply figures should be established from verified contracts and market data. The project website and repository provide the starting points for reviewing its current technical work and the distinction between implemented features and planned launches.

The repository also contains tools for reviewing deployment parameters and monitoring contract relationships. These tools can be exercised in isolated simulations before an operator signs a production transaction. A proposed revision to the distribution and governance design is available for review in [pull request 91](https://github.com/Rocket-Harbor-420/Ajolopeso/pull/91). A passing simulation does not establish a live market or an active token contract.

## Before submitting

1. Confirm the representative, correspondence email, project launch date, country and official social account. If the form accepts a preview without a project X account, describe the creator account accurately.
2. Recheck the public health endpoint and any production deployments. Replace `NA` only with an independently verified production token address.
3. Review the actual form fields and current terms. Obtain the representative's acceptance of the accuracy and privacy declarations. Do not send duplicate requests or select paid priority without a budget.
4. Submit once through the official form, retain the acknowledgment and record the ticket in the CRM. A submission does not establish an approved listing.

## Identity collision check

Search results also include an unrelated [Ajolopeso VIP entertainment app](https://apps.apple.com/us/app/ajolopeso-vip/id6479267296) by a different developer. Do not use its 2024 release date or activity as evidence for this project. The creator's LinkedIn profile and the project repository identify the payments project separately.

Sources: [CMC listing criteria](https://support.coinmarketcap.com/hc/en-us/articles/360043659351-Listings-Criteria) and [official request form guide](https://support.coinmarketcap.com/hc/en-us/articles/360018997951-Link-to-Request-Form).
