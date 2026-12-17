# AJOP stablecoin distribution — deployment review

Version 1, 17 December 2026. Owner and project creator José Roberto de la Vega Arvizu. Status is a review candidate. No deployment, sale, or receipt of funds is established by this document.

The candidate preserves the proposed 42 trillion AJOP fixed supply, 5% operator allocation and 95% sale inventory. USDC and USDT are the only accepted assets. Each nominal unit purchases 100 AJOP, with the payment rounded up to the smallest unit. This quote does not use an oracle and does not guarantee a USD value or market price. Depegging, issuer controls, liquidity, demand and legal classification remain risks.

The contract starts paused, permits purchases only inside the configured window, forwards payment to the fixed treasury and checks its balance increase. The owner can pause and unpause during the window. Ownership transfer requires acceptance by the new owner. Ownership renunciation is disabled. After expiry, anyone can move remaining AJOP to the fixed unsold recipient. The recipient cannot be changed. Tokens accidentally sent to the contract are also swept to that recipient after expiry.

## Decisions required before deployment

The announced launch is 1 January 2027 at 00:00 Mexico City time. The owner must approve the chain, exact start and end timestamps, canonical USDC and USDT contracts and decimals, operator allocation address, treasury, owner and unsold recipient. Verify control and recovery of each role. The end date and recovery destination are open decisions. Check issuer documentation and live chain code independently. Obtain the applicable legal and security reviews and approve the gas budget and operating procedure. If the start time has passed, a new approved future timestamp is needed to deploy.

The contract has no refund, redemption, price support, liquidity provision or mint authority after construction. Stablecoins mistakenly sent directly to the contract have no recovery function. The owner should use a recoverable multisig when approved. An owner unpause is still required during the window. No date automatically enables sales.

## Unsigned review package

Install dependencies with `npm ci`. Supply a JSON file with `chainId`, `operator`, `treasury`, `owner`, `unsoldRecipient`, `usdc`, `usdt`, `usdcDecimals`, `usdtDecimals`, `startsAt` and `endsAt`. Timestamps are Unix seconds. Use only public addresses and approved parameters. Do not include secrets.

Run `node scripts/prepare-ajop-stablecoin-distribution.mjs CONFIG.json NEW_DIRECTORY`. It compiles the source, validates input shape and writes an unsigned creation payload and a manifest with source and creation-data hashes. It does not connect to a wallet, validate network token authenticity, estimate gas or broadcast. Independently reproduce and review the payload and obtain a current gas estimate before any operator signature. The tool refuses to overwrite an existing directory.

## Read-only gas estimate

Set `AJOP_READONLY_RPC` to a trusted HTTPS RPC and run `node scripts/estimate-ajop-distribution-readonly.mjs CONFIG.json SENDER_ADDRESS`. The script checks the chain ID, token code and decimals, then estimates creation gas and reads the sender balance. It does not sign or submit. Code and decimals alone cannot establish issuer identity. Verify addresses against issuer records and confirm control of all roles separately.

On 17 December 2026 at 11:05 UTC, an illustrative Ethereum mainnet simulation at block 26649647 returned 1,630,086 gas and 163,838,649 wei per gas, or 267,071,087,993,814 wei in estimated fees. The creation hash was `0x490eccd32bb5256fc082ade570ef90b0b9cfa4d097150ce0f9c7f823bd04056a`. This scenario used placeholder role addresses, an illustrative 1 January to 1 February 2027 window and Ethereum USDC and USDT addresses from [Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses) and [Tether](https://tether.to/en/supported-protocols/). The placeholder roles and end date are not approved deployment parameters. The estimate excludes subsequent transactions, and fees may change. No funds were spent.

## Verification

Run `node --test scripts/prepare-ajop-stablecoin-distribution.test.mjs`. For isolated chain tests install `ganache@7.9.2` separately and set `AJOP_GANACHE_MODULE` to its module path, then run `node --test scripts/test-ajop-stablecoin-safeguards.mjs`. The tests use synthetic stablecoins and a loopback chain. They exercise both payment paths, time gates, two-step ownership, fee-token rejection and post-expiry recovery. They do not establish an independent audit or a production deployment.
