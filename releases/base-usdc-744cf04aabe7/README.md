
# Base / USDC payment runtime candidate

Created by José Roberto de la Vega Arvizu. Source index: 744cf04aabe7e9430499de051a2dcdfded7c95413383eecffe1c458cc596e48d.

The portable bundle contains 83 runtime files, the source index and a release manifest. With Node.js 24, place the bundle and extractor in the same directory, then run:

    node extract-base-usdc-744cf04aabe7.mjs base-usdc-release
    node base-usdc-release/verify-release.mjs

Bundle SHA-256: a6daa706fd84cff2539efc9900573afc46762b9c19c439b589793e37e043d37e.

The release is a deployment candidate. Payments remain paused until infrastructure, budget, operator controls and production acceptance are in place. The bundle does not deploy a contract or authorize real payments. See https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/base-usdc-release.html for the public release page.
