# Ajolopeso Solana Quote Lab

A small checkout experiment for merchants who need a clear MXN price and a Solana Devnet receipt. CoinGecko supplies the live SOL/MXN reference price; Solana Pay creates a request that a test wallet can inspect.

## Run locally

Serve this directory with any static HTTP server and open `index.html`. No build step, package dependencies, environment variables, or API key are required.

## Try the flow

1. Enter an order amount in MXN and a valid Solana public key as the recipient.
2. Get a live SOL/MXN quote from CoinGecko.
3. Build a Solana Pay request for Devnet with a unique reference.
4. Open it in a Devnet wallet and send a test transfer if you choose. The app never signs or broadcasts.
5. Check the receipt. The app looks for a finalized successful Devnet transaction with the matching reference, recipient, and amount.

## How CoinGecko is used

The `simple/price` API supplies SOL/MXN data used to estimate how much SOL corresponds to the merchant's MXN order. The quote is informational and can change; it is not a guaranteed exchange rate. The interface shows the update time and CoinGecko attribution. The public endpoint can rate-limit requests.

## How Solana is used

The checkout creates a Solana Pay transfer URI for Devnet, adds a unique reference, and checks Devnet transaction history for a finalized matching payment. Wallet approval is performed by the user. The page does not store private keys, connect an account, or handle real funds.

## Scope and safeguards

- Devnet only; test assets have no monetary value. The demo does not sell AJOP or promise token delivery.
- Fees are excluded from the SOL estimate. Refresh the quote before building a request; requests expire after 15 minutes. Editing the order or recipient invalidates the old request.
- The recipient and reference are public chain data. No account or order history is stored by the page.
- A payment is not reported as verified until the matching finalized receipt is present.

## Built during Long Tail

This separate Ajolopeso experiment was built starting 5 December 2026 for the CoinGecko × Superteam Long Tail hackathon. It is separate from the existing EVM demo and uses a different payment network and receipt format. The public demo is linked from Ajolopeso.

## Demo video

The capture script is in `DEMO-VIDEO-SCRIPT.md`. Show a finalized-payment scene only after a genuine matching Devnet transaction; otherwise show the pending result and explain it accurately.

## Environment template

`.env.example` is included for clarity; this browser-only prototype currently needs no environment values. Never place API keys, seeds, or private wallet keys in this package.
