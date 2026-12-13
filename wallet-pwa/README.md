# Ajolopeso Wallet PWA prototype

Standalone, local-first wallet prototype for **Arbitrum Sepolia only**. It generates or imports a BIP-39 phrase/private key, encrypts the secret locally with WebCrypto AES-GCM and PBKDF2-HMAC-SHA-256, and uses viem to sign native ETH or ERC-20 testnet transfers. Users must enter a test-token contract address manually; the app checks its bytecode, symbol, decimals, and balance before preparing a transfer. It never requests an ERC-20 allowance. The service worker caches the app shell; the encrypted vault stays in that browser origin's local storage.

The wallet and merchant SDK are separate origins when deployed. The wallet page has a restrictive Content Security Policy, no third-party scripts, no analytics, and only connects to the public Arbitrum Sepolia RPC. The wallet never submits an unencrypted key or phrase. A signed transaction is sent to the RPC and is public on-chain.

Ajolopeso does not require an external audit as a deployment prerequisite: deployed code and transactions are public for anyone to inspect, and community review can follow. This wallet remains a testnet prototype; it has not been prepared or declared for production use with valuable assets. This does not claim that the prototype has received an independent audit. Ajolopeso has no deployed test token yet, so its ERC-20 support is generic and requires an existing Arbitrum Sepolia test-token contract. Offline mode can unlock the local vault and show the address, but cannot check balances or send/settle payments. A forgotten vault password can only be recovered from the exported phrase/private key.

## Build

Install the declared dependencies in this directory, then run `npm run build`. The build output is a static PWA in `dist/`. The app registers `sw.js` and requires HTTPS for installability and WebCrypto.

## Key handling

- The encryption password is not stored.
- Vault encryption uses AES-GCM-256 with a fresh random salt/IV and PBKDF2-HMAC-SHA-256 at 600,000 iterations.
- The BIP-39 phrase/private key is decrypted only into the in-memory session when the wallet is unlocked.
- Export is explicit and reveals the recovery secret on-screen; anyone who sees it can control that testnet account.
- Browser extensions, malware, compromised devices, or future code changes on the wallet origin can still expose an unlocked wallet. The prototype has not had an independent security review.
