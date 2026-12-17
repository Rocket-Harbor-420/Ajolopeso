# Base router operator handoff

The runner prepares an unsigned deployment draft and verifies it against two
read-only Base RPC providers. It never signs, broadcasts, activates payments or
authorizes spending. Run it from a clean checkout after compiling the router.
Supply the actual approved public addresses and an existing private directory
outside the repository. The treasury is immutable. Using one address for all
roles concentrates control and is a scenario to review, not an approval.

~~~powershell
npm run compile:payment-router
./scripts/prepare-base-router-operator-handoff.ps1 `
  -Deployer $approvedDeployer `
  -Treasury $approvedTreasury `
  -InvoiceManager $approvedManager `
  -OutputDirectory $privateDirectory
~~~

The output identifies the verified draft and its expiry. A failed verification
leaves the file marked `unverified` and the operator must not sign it. The draft
expires after five minutes. Re-run immediately before review and compare the
wallet's network, creation data, nonce and total fees with the draft. The
operator separately approves the roles and spending limit and signs on their
own device. Do not send seeds or private keys to the runner. Deployment alone
does not enable payments. Follow the production handoff for on-chain checks,
pause controls, recovery and the separately authorized payment pilot.
