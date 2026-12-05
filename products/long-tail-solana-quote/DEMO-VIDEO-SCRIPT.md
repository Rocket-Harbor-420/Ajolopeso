# Long Tail demo video script — Consumer Apps

Target length: 2:40. Record in English. Keep the browser zoom at 100%, show the CoinGecko attribution beside the quote, and use a clean Solana Devnet wallet with test funds only.

## 0:00–0:18 — The customer task

**On screen:** Open the Ajolopeso Solana Checkout Lab at the public demo URL. Show a sample order in Mexican pesos.

**Narration:** “A merchant sets a price in pesos. The buyer wants a clear amount in SOL and a receipt the merchant can match to this order.”

## 0:18–0:42 — Live market data

**On screen:** Request the SOL/MXN quote. Keep the returned price, update time and CoinGecko attribution visible.

**Narration:** “The quote uses CoinGecko’s live SOL/MXN market price to estimate the transfer amount. It shows when the market data was updated, so the buyer can review the estimate before creating a request.”

## 0:42–1:05 — A specific order request

**On screen:** Enter a Solana Devnet recipient and a short order description. Create the Solana Pay request and show the unique reference, quoted amount and Devnet label.

**Narration:** “Each request includes a fresh reference and the intended recipient and amount. The demo accepts only receipts finalized within fifteen minutes. The wallet can still send later, but the demo will not verify a late payment.”

## 1:05–1:42 — Wallet payment

**On screen:** Open the Solana Pay request in a Devnet wallet. Pause so the network and amount are readable. Approve only a test transfer after checking the wallet screen. Return to the demo.

**Narration:** “The customer reviews and approves the test transfer in their own wallet. Ajolopeso does not sign or send it.”

**Capture condition:** Use a finalized Devnet transaction matching the request. If none is available, omit this shot and do not imply a payment occurred.

## 1:42–2:10 — Receipt check

**On screen:** Select “Check payment receipt.” Show the finalized result, transaction signature, recipient and amount.

**Narration:** “The receipt check searches for the unique reference and confirms a successful finalized transaction credited at least the quoted SOL amount to the expected recipient.”

## 2:10–2:28 — A mismatch stays unverified

**On screen:** Create a fresh request and show the pending state before any matching transaction exists. If available, show a transaction for a different recipient or amount and the unverified result.

**Narration:** “A missing or mismatched receipt stays unverified. A price quote alone never marks an order as paid.”

## 2:28–2:40 — Close

**On screen:** Show the Ajolopeso brand, the testnet label, and the demo URL.

**Narration:** “This is an Ajolopeso experiment built for the CoinGecko and Superteam Long Tail hackathon. The demo uses CoinGecko market data and Solana Devnet. Learn more at the public Ajolopeso demo.”

## Recording checklist

- Confirm the site and browser are displaying Devnet, not mainnet.
- Use a dedicated test wallet and test funds only; never show a recovery phrase or private key.
- Capture a fresh quote and its source attribution.
- Show only a finalized Devnet transaction as a successful receipt.
- Keep the complete recording under three minutes and make the link viewable to judges.
- Preserve two to four stills: live quote, generated request, wallet confirmation screen without secrets, and finalized receipt.
