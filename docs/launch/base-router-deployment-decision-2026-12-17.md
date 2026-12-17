# Decisión de despliegue del router comercial en Base

17 de diciembre de 2026 · Responsable José Roberto de la Vega Arvizu · Estado pendiente de decisión del operador

## Alcance

El candidato es `BaseUsdcInvoiceRouter`, para facturas USDC en Base Mainnet (chain ID 8453). Este despliegue no emite AJOP ni abre su venta. El contrato comienza pausado. La dirección de tesorería es inmutable y el gestor de facturas puede rotarse mediante el procedimiento de dos pasos documentado en `base-router-production-handoff-2026-12-17.md`.

## Simulación observada

La evidencia `base-router-live-readonly-evidence-2026-12-17.json` recoge la verificación con dos RPC. Ambos coincidieron en nonce, coste de gas estimado y hash del runtime simulado. La cotización caduca a las 07:16:56 UTC. El coste máximo observado fue 0.000013016232278065 ETH, con saldo observado de 0.001289783737279621 ETH. Son valores históricos de la simulación. Deben recalcularse antes de firmar.

La dirección predicha `0x163665C04D4355dB1424d480e19417a0Ac97f2AB` depende del nonce. No acredita un contrato desplegado. No se firmó ni transmitió una transacción.

## Decisiones del operador

1. Confirmar la dirección del desplegador, la tesorería y el gestor de facturas. La simulación usó `0x556cA364EA9512fca9E501349630EfF15f16B9a9` para los tres roles como hipótesis. Confirmar el control y recuperación de cada dirección. Usar una sola concentra los roles.
2. Aprobar el límite de gasto actualizado y el despliegue del router comercial. Una cotización vencida requiere una nueva simulación y verificación en dos proveedores antes de la firma en Ledger.
3. Tras el despliegue, comprobar dirección, bytecode y roles en cadena. Configurar la infraestructura y la conciliación. La activación de cobros requiere una operación mínima mainnet autorizada y conciliada, revisión de recuperación y controles operativos.

## Preparación sin firma

Seguir `base-router-production-handoff-2026-12-17.md` para generar el borrador local sin firma y verificarlo. Los scripts no transmiten la transacción. El importe de la prueba de pago y su origen se aprueban por separado. Un pago interno de prueba no constituye ingreso externo.
