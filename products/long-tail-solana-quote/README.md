# Ajolopeso Solana Quote Lab

New standalone Ajolopeso product prototype for the CoinGecko × Superteam Long Tail hackathon. The product prices an order in MXN, fetches the current SOL/MXN price from CoinGecko, generates a Solana Pay transfer URL for Devnet with a unique reference, and checks finalized Devnet transactions for the requested recipient and amount.

Created by **José Roberto de la Vega Arvizu** as a new Ajolopeso product experiment on 5 December 2026.

## Run locally

Serve this directory with any static HTTP server, then open `index.html` in a modern browser. The app uses only browser JavaScript and has no build step or package dependencies.

## Try the flow

1. Enter an order amount in MXN and a valid 32-byte Solana public key as the recipient.
2. Select **Get live SOL quote**. The app calls CoinGecko's public `simple/price` API for SOL/MXN.
3. Select **Build payment request**. The app creates a unique 32-byte reference and a Solana Pay link tagged for Devnet.
4. Open the link in a Solana wallet configured for Devnet and send a test transfer. The app never signs or sends a transaction itself.
5. Select **Check payment receipt**. The app looks up the reference on Solana Devnet and marks it verified only if a finalized, successful transaction includes the reference and credits at least the quoted amount to the entered recipient.

## Scope and safeguards

- Solana Devnet only. The app does not accept production payments, sign transactions, collect private keys, sell AJOP, or promise token delivery.
- The SOL estimate uses volatile market price and excludes wallet/network fees. The payment request uses the same six-decimal SOL amount shown in the quote, so receipt verification compares the exact displayed amount. The demo accepts only finalized transactions whose block time falls within 15 minutes after request creation; the wallet URI itself cannot prevent someone from sending later, and the demo will not verify a late payment. Changing the order or recipient invalidates the old request.
- The public browser calls CoinGecko and the Solana Devnet RPC. The recipient address and generated reference are public-chain data. No account, API key, cookies, or order history are stored by this page.
- CoinGecko attribution is visible next to the quote. No API key is committed in this package.

## How CoinGecko API is used

The app requests the current SOL price in MXN from CoinGecko's `simple/price` endpoint. The returned market price is used to calculate the SOL estimate for the merchant's MXN order; it is not a promised exchange rate or a settlement guarantee. Each quote shows its update time and the UI links to CoinGecko attribution. The public endpoint can rate-limit requests, so quote refresh can fail and the UI displays that error. No API key is required by this prototype and no key is stored in the browser or repository.

## How Solana is used

Solana is the payment network for the demo. It builds a Solana Pay transfer URI for Devnet, adds a fresh reference address to the request, and reads Devnet transaction history to check that the reference, recipient, finalized success and received amount match. The browser never signs or broadcasts a payment. A user must open the request with a Devnet wallet and approve any test transfer themselves.

## Built for the December 2026 hackathon

This standalone feature was started on 5 December 2026 as a new Ajolopeso product experiment. It is separate from the existing EVM payment demo and uses a different network and receipt format. The public Site demo is linked from Ajolopeso's product section. This repository branch was published on 11 December 2026 at https://github.com/Rocket-Harbor-420/Ajolopeso/tree/submission/coingecko-solana-quote-dec-2026/products/long-tail-solana-quote.

## Environment template

The prototype needs no environment variables. `.env.example` is included to make that explicit; never place API keys, wallet secrets or recovery phrases in it.

## Hackathon status

The public demo is at `https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/solana-quote-lab.html`. This source is included in the public repository branch linked above. Superteam Earn's home page lists a 15 December 2026 submission close; the track page separately gives 12 December 23:59 UTC as the deadline for a complimentary API access form. Neither deadline is evidence that a submission has been made. As of 11 December, the video is not published and the repository contains one genuine screenshot; the listing asks for two to four screenshots/GIFs plus a public video up to three minutes. The current submission requirements, terms review and status are recorded in the Ajolopeso project materials. A complimentary CoinGecko Analyst key is optional for this prototype, which currently calls CoinGecko's public endpoint.

## Submission video

The timed demo script and capture checklist are in [`DEMO-VIDEO-SCRIPT.md`](DEMO-VIDEO-SCRIPT.md). Record the finalized-payment scene only after a genuine matching Devnet transaction; otherwise leave that shot out and describe the run as incomplete. The script does not replace the required public GitHub repository or video submission.
