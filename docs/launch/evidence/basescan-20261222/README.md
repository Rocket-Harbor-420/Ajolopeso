# AJOP BaseScan verification evidence

Checked on 2026-12-22 UTC. The public BaseScan token page identifies Ajolopeso (AJOP), but its Contract tab showed the source as unverified and the Info tab did not show the project website. Sourcify independently reports an `exact_match` for both creation and runtime bytecode. These are separate verification systems.

The included `standard-input.json` was exported from the public Sourcify record. `manifest.json` records the source URL, deployment transaction, compiler and file SHA-256. The compiler is `0.8.37+commit.f401782d`, with Cancun, via-IR and optimizer enabled for 200 runs. The target is `src/tokens/AjolopesoProgressive.sol:AjolopesoProgressive`. The project source declares `UNLICENSED` and the dependencies retain their own notices.

## BaseScan procedure

1. Check the file hash against `manifest.json` and open the [official verification form](https://basescan.org/verifyContract?a=0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B).
2. Select Solidity Standard JSON Input, the compiler above and No License for the project source. Use the included JSON and the fully qualified target. Confirm the form's terms with the operator before submitting.
3. Check the public Contract tab for a successful verification result. Record the result and any errors without claiming BaseScan verification in advance.
4. For the website, logo and social links, use the [official token update form](https://basescan.org/tokenupdate). It requires a BaseScan account and the platform's ownership verification process. The operator should perform any required ownership signature using the creator address after reviewing the message.

No BaseScan submission or ownership signature was performed in this check. Standard updates are free according to the [BaseScan guidelines](https://info.basescan.org/how-to-update-token-info/). Do not purchase priority review without budget approval.
