# Ajolopeso public identity on Base

Ajolopeso is the payment and reconciliation tools project created by José Roberto de la Vega Arvizu. AJOP is the intended token symbol. The deployed Base contract is the launch coordinator. It is not the ERC-20 token.

| Resource | Reference |
| --- | --- |
| Network | Base Mainnet, chain ID 8453 |
| Coordinator | [0x163665C04D4355dB1424D480e19417a0Ac97f2AB](https://basescan.org/address/0x163665C04D4355dB1424D480e19417a0Ac97f2AB#code) |
| Creation | [Deployment transaction](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf) |
| Source | [AjopProgressiveLaunchCoordinator](../../src/launch/AjopProgressiveLaunchCoordinator.sol) |
| Compilation verification | [Sourcify exact match](https://repo.sourcify.dev/8453/0x163665C04D4355dB1424D480e19417a0Ac97f2AB) |
| Website | [Ajolopeso](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) |

Sourcify confirms that creation and runtime bytecode match. This does not establish a security audit, token issuance, sales or a market price. The Solidity contract name is AjopProgressiveLaunchCoordinator. A BaseScan public name tag is subject to explorer review.

## Explorer status · 21 December 2026

Sourcify confirmed an exact match at 04:48 UTC. Forwarding to Etherscan returned a daily limit of 500 submissions. The Blockscout submission was queued at the last check. BaseScan did not yet show verified source at the subsequent check. Check each service before reporting publication.

After npm ci, prepare the original Standard JSON input from the repository root

    node scripts/prepare-ajop-explorer-verification.mjs <output-file.json>

The compiler is 0.8.37+commit.f401782d with 200 optimizer runs, viaIR and Cancun EVM. The fully qualified identifier is src/launch/AjopProgressiveLaunchCoordinator.sol:AjopProgressiveLaunchCoordinator. The constructor takes the operator's public address. Do not use the coordinator address as the token contract in listing applications.

## Public repositories

- [Main repository](https://github.com/Rocket-Harbor-420/Ajolopeso)
- [Odoo](https://github.com/Rocket-Harbor-420/Ajolopeso-Odoo)
- [Solana quote lab](https://github.com/Rocket-Harbor-420/ajolopeso-solana-quote-lab)
- [Confidential receipts](https://github.com/Rocket-Harbor-420/ajolopeso-confidential-receipts)
- [Stellar receipts](https://github.com/Rocket-Harbor-420/ajolopeso-stellar-receipt-lab)
- [Legacy AJOL metadata](https://github.com/Rocket-Harbor-420/Ajolopeso-json), separate from AJOP
