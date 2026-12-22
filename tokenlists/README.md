# Ajolopeso Base token list

This project-maintained list provides AJOP metadata in the [Token Lists format](https://github.com/Uniswap/token-lists). It is available for integrators to import from the [raw JSON URL](https://raw.githubusercontent.com/Rocket-Harbor-420/Ajolopeso/main/tokenlists/ajop.base.tokenlist.json).

The list describes the token deployed on Base Mainnet, chain ID 8453, at [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/token/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B). The name, symbol and 18 decimals were checked against the [public chain evidence](../docs/launch/ajop-market-evidence-20261222.json). The logo belongs to the project.

This is an issuer-maintained metadata list. It does not establish a listing, market, endorsement, liquidity or price on Uniswap or any exchange. Integrators should verify the chain and contract address before using it.

Follow semantic versioning when updating the list. Changes to an existing token's metadata require a patch increment. Adding a token requires a minor increment. Removing a token or changing its address or chain requires a major increment. Update the timestamp when publishing a new version.

Run `node --test tokenlists/ajop.base.tokenlist.test.mjs` from the repository root to check the project-specific fields. The upstream [JSON schema](https://github.com/Uniswap/token-lists/blob/main/src/tokenlist.schema.json) defines the complete format.
