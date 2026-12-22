# Ajolopeso public identity on Base

Ajolopeso is the payment and reconciliation tools project created by José Roberto de la Vega Arvizu. The token symbol is AJOP. The following addresses have distinct roles on Base Mainnet (8453).

| Resource | Reference |
| --- | --- |
| AJOP token | [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B#code) |
| Token source | [Sourcify exact match](https://repo.sourcify.dev/8453/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B) |
| Coordinator | [0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D](https://basescan.org/address/0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D#code) |
| Coordinator source | [Sourcify exact match](https://repo.sourcify.dev/8453/0xfB9c06B4B62B1949D90B96cA7ca4d7c320639D7D) |
| Launch | [Transaction](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) |
| Sale | [Sale contract](https://basescan.org/address/0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6) |
| Website | [Ajolopeso](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) |

The [deployment evidence](ajop-direct-base-deployment-20261222.json) distinguishes launch and sale activation. The previous coordinator 0x163665C04D4355dB1424D480e19417a0Ac97f2AB is historical and is not the token.

## Explorer status · 22 December 2026

The [public market check](ajop-official-market-check-20261222.md) records exchange responses and the limits of those observations.

Sourcify confirmed exact creation and runtime matches for the token and coordinator at 06:57 UTC. Etherscan forwarding returned rate limits and Blockscout forwarding produced verification IDs. BaseScan had not yet displayed verified source at the last check. A public name tag requires BaseScan review and may require proof of control. Source verification does not establish an audit, commercial listing, revenue or market capitalization.

To prepare Standard JSON from the repository root after npm ci

    node scripts/prepare-ajop-explorer-verification.mjs token <output.json>
    node scripts/prepare-ajop-explorer-verification.mjs coordinator <output.json>

The compiler is 0.8.37+commit.f401782d with 200 optimizer runs, viaIR and Cancun EVM.

## Public repositories

- [Main](https://github.com/Rocket-Harbor-420/Ajolopeso)
- [Odoo](https://github.com/Rocket-Harbor-420/Ajolopeso-Odoo)
- [Solana quote lab](https://github.com/Rocket-Harbor-420/ajolopeso-solana-quote-lab)
- [Confidential receipts](https://github.com/Rocket-Harbor-420/ajolopeso-confidential-receipts)
- [Stellar receipts](https://github.com/Rocket-Harbor-420/ajolopeso-stellar-receipt-lab)
- [Legacy AJOL metadata](https://github.com/Rocket-Harbor-420/Ajolopeso-json), separate from AJOP
