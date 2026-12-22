# Circle grant evidence update

22 December 2026 · Ajolopeso · José Roberto de la Vega Arvizu

## English

The [merchant readiness endpoint](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz) returned HTTP 200 with two healthy RPC checks. Payment intake remains paused. The service root returned 404, so use the readiness endpoint as evidence. [Arc Lab](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/arc-usdc-lab.html) returned HTTP 200.

The [Base launch](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) and [direct-sale activation](https://basescan.org/tx/0xed592344711cd41f4ba7f11fb487eaef5bfeca668978bdf3a9c75aa07fc3ce21) are separate from the paused merchant API. Reconciliation through finalized block 73,703,995 reported zero USDC purchases. No external revenue is claimed.

The CCTP Base-to-Arc fee quote was queried at 09:41 UTC. It created no transaction and excludes gas, relay and other fees. Reproduce with `node scripts/quote-cctp-usdc-fees.mjs base arc 10`. The proposed Arc pilot still requires funding, review and operator approval before production activation.

## Español

El [punto de disponibilidad](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz) respondió HTTP 200 con dos comprobaciones RPC saludables. La recepción de pagos sigue pausada. La raíz del servicio respondió 404, por lo que la evidencia se consulta en el punto de disponibilidad. [Arc Lab](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/arc-usdc-lab.html) respondió HTTP 200.

La [creación en Base](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) y la [activación de venta directa](https://basescan.org/tx/0xed592344711cd41f4ba7f11fb487eaef5bfeca668978bdf3a9c75aa07fc3ce21) son independientes de la API comercial pausada. La conciliación hasta el bloque finalizado 73.703.995 registró cero USDC en compras. No se acredita ingreso externo.

La consulta de comisiones CCTP de Base a Arc se realizó a las 09:41 UTC. No creó una transacción y excluye gas, retransmisión y otros costes. Se reproduce con `node scripts/quote-cctp-usdc-fees.mjs base arc 10`. El piloto Arc propuesto requiere financiación, revisión y aprobación del operador antes de activar producción.

## Application

Use this evidence with the [English application](circle-grant-application-20261221-en.md) and [Spanish proposal](circle-developer-grants-proposal-2026-12-17.md). Application submission, legal identity, screening and grant terms remain pending.
