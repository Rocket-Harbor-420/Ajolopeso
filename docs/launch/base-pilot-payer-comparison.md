# Comparación de pagadores para el piloto Base/USDC

El comando compara entre una y cinco direcciones públicas autorizadas para el piloto de 0.01 USDC. Excluye al receptor y no firma ni transmite transacciones. Consulta dos RPC HTTPS y reutiliza las comprobaciones de saldo, simulación y estimación de comisiones del preflight.

```powershell
node scripts/compare-base-pilot-payers.mjs 0xDIRECCION_PUBLICA_DEL_PAGADOR
```

Sustituye el marcador por una dirección EVM válida. Se pueden añadir otras direcciones públicas como argumentos separados. Para utilizar proveedores propios configura `BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL` con orígenes HTTPS distintos.

`ready_for_wallet_review` indica que las comprobaciones previas pasaron en ese momento. El pagador debe estar autorizado y revisar el importe, la red, el destinatario y las comisiones vigentes en su cartera. La estimación no garantiza el coste final. `not_ready` incluye motivos y `unverified` indica que el preflight no pudo completarse. El resultado no abre la recepción ni crea órdenes.

Para ejecutar el piloto, sigue [la matriz de aceptación](production-acceptance-matrix-2026-12-20.md) y el procedimiento de `scripts/sites-mainnet-pilot.ps1`. Una operación financiada por el operador se registra como interna. El reconocimiento de ingresos externos requiere comprobar su origen por separado.

## English

Compare up to five authorized public payer addresses for the 0.01 USDC Base pilot. The command performs read-only checks against two HTTPS RPC providers and never signs or broadcasts. A ready result is a prompt for wallet review. The payer must verify consent, the destination, network, amount and current fees. The check creates no order and does not open intake.