# AJOP · supply evidence for market-data review

22 December 2026. Base Mainnet, chain ID 8453. This is a dated on-chain observation, not a CoinMarketCap approval or a circulating-supply attestation.

The [token](https://basescan.org/token/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B) reported 4,200,000,000,000 AJOP total supply and 42,000,000,000,000 AJOP maximum supply at [finalized block 73708043](https://basescan.org/block/73708043), timestamp 09:33:04 UTC. Base and Tenderly RPCs returned the same block hash and `totalSupply`, `MAX_SUPPLY`, `decimals`, and the two balances below at that block. The block hash was `0x77d0a8e222f7b850cbdb4c00cfc314886fb488f9e7698d153e77481d0242d75e`. Token precision is 18 decimals.

| Address | Balance in AJOP | Interpretation |
| --- | ---: | --- |
| [Team vault](https://basescan.org/token/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B?a=0xE84F33B2265f39912516Cc2B7ac8bc73bf70B096) | 2,100,000,000,000 | Vault allocation, released only when maximum issuance is reached |
| [Initial allocation recipient](https://basescan.org/token/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B?a=0xE731C2f3dcd2BDd4A4aD3f48BC56bF52eB3D1c4A) | 2,100,000,000,000 | Initial allocation recipient; this balance alone does not establish public float |

The remaining 37,800,000,000,000 AJOP had not been issued at the observed block. The sale mints against USDC purchases under the [sale contract](https://basescan.org/address/0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6#code). The vault release is contingent on reaching the maximum supply. Neither event has a fixed calendar date. See the [verified token code](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B#code) and [launch evidence](ajop-market-evidence-20261222.json).

Circulating supply is not established by subtracting the vault alone. A reviewer must classify team-controlled and other reserved holdings, determine control of the initial recipient, and account for actual public distribution. The initial recipient is distinct from the coordinator operator address. No verified public float or market capitalization is claimed here. The direct sale rate is not an independently observed market price.

For CoinMarketCap Annex C, verify all applicable reserve addresses and ownership classifications at the selected block before providing a circulating-supply figure. For Annex M, describe conditional minting and the vault release to the reviewer. A fixed-date vesting schedule would misrepresent the current contract. The [official listing criteria](https://support.coinmarketcap.com/hc/en-us/articles/360043659351-Listings-Criteria) explain the submission route and evidence requirements.
