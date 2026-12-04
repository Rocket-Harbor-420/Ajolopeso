# Simulación Foundry del bootstrap — 4 dic 2026

## Resultado

`npm run prepare:bootstrap:testnet` y `scripts/run-ledger-bootstrap.ps1` terminaron correctamente para Arbitrum Sepolia (chain ID 421614). El segundo comando ejecutó Foundry sin `--broadcast`; la salida fue `SIMULATION COMPLETE` y guardó el dry-run bajo `broadcast/DeployArbitrumSepoliaBootstrap.s.sol/421614/dry-run/run-latest.json`.

La generación y simulación utilizaron el mismo artefacto de Foundry:

- Initcode: 39,593 bytes.
- SHA-256 del initcode y valor fijado en el guard antes de permitir la revisión: `b99912a99fc26ac6e0a9960ee5366b6f61035d5905923b3040be1e3c9b07cfb6`.
- Saldo observado: 0.014 ETH de prueba; nonce 0.
- Estimación: 7,942,101 gas; límite con margen: 9,530,521 gas; costo máximo observado: 0.000381411459950521 ETH de prueba.
- Dirección bootstrap prevista para nonce 0: `0x48f8224E72E2e7Ab60751A6f03bd7CC9c2e905AA`.
- En el payload: `signed=false`, `broadcast=false`, `agent_session_key_created=false`, `issuance_enabled=false`.
- La simulación reporta `exactArtifactMatch=true`; la inspección del archivo de salida no encontró campos con nombres de clave privada, semilla o firma.

Se repitieron además `npm run test:preflight` (4/4) y `forge test` (32/32: 28 de reserva/oráculos y 4 del bootstrap).

El verificador nuevo `npm run verify:bootstrap:testnet -- <tx-hash>` se ejecutó con éxito contra una instancia local y efímera de Anvil configurada con chain ID 421614. Allí se desplegó localmente el mismo artefacto desde la cuenta de operador simulada y se validaron el recibo, el evento, las diez direcciones, bytecode, configuración de gobierno y roles, límites, suministro inicial y emisión desactivada. Esto valida el verificador y la inicialización local; no es un despliegue ni una transacción de Arbitrum Sepolia.

Al cerrar esta revisión se volvió a ejecutar el verificador después de añadir la comprobación del bytecode del bootstrap (además de sus nueve contratos hijos). Resultado: `verified_testnet_bootstrap`, `allContractsHaveCode=true`, con transacción local `0xa5eac3e66900748d3d3ec4354423b0c9e498153b701a9f14f6bbef47bf9c4ce4` y dirección bootstrap `0x48f8224e72e2e7ab60751a6f03bd7cc9c2e905aa`. La instancia Anvil local fue detenida después de la verificación.

## Corrección incorporada en la fuente local

`prepare-bootstrap-transaction.mjs` ahora ejecuta `forge build` y toma ABI/bytecode del artefacto Foundry que usa la simulación. Antes generaba el payload con la salida de solc-js mientras la simulación ejecutaba Foundry; sus metadatos producían initcode distinto aunque el tamaño coincidiera. El guard SHA en `run-ledger-bootstrap.ps1` quedó alineado con el artefacto Foundry verificado. El script también resuelve Foundry desde la ruta instalada documentada.

## Estado y siguiente gate

La transacción de Arbitrum Sepolia quedó unsigned y no se transmitió. No existe todavía contrato desplegado en testnet como resultado de este ciclo ni pago E2E de una orden. El bootstrap de demo mantiene emisión desactivada y utiliza un guardián derivado del mismo Ledger, así que no constituye custodia independiente. Antes de la firma, el operador debe revisar red, remitente, creación, valor cero, costo máximo y guardian en su dispositivo. Después del despliegue, correr el verificador contra el hash de transacción y completar los casos E2E de pago y conciliación.

La corrida y los tests no son financiación ni ingreso. El balance citado es ETH de faucet para testnet y no tiene valor liquidado para Ajolopeso.

## Revalidación por RPC público — 4 dic 2026

El endpoint de Arbitrum Sepolia utilizado sigue siendo `https://sepolia-rollup.arbitrum.io/rpc` (chain ID 421614), según la [página oficial de información de Arbitrum](https://docs.arbitrum.io/chain-info). Se actualizó el payload con lecturas RPC y se repitió `scripts/run-ledger-bootstrap.ps1` sin `-Broadcast`: el resultado terminó en `SIMULATION COMPLETE` en el bloque 334900225.

En esta nueva lectura, la cuenta conserva balance 0.014 ETH de prueba y nonce 0; estimación 7,942,101 gas, límite con margen 9,530,521 y costo máximo 0.000382821977058521 ETH de testnet. La dirección bootstrap predicha continúa `0x48f8224E72E2e7Ab60751A6F03bd7CC9c2e905AA`; valor de la transacción 0, emisión desactivada, estado sin firma y sin broadcast. Foundry guardó la simulación en los directorios locales ignorados `broadcast/` y `cache/`; no se añadieron a Git.

Esto confirma el ensayo de creación, no que el contrato esté desplegado ni que exista aún un pago E2E conciliado. Ninguna transacción fue firmada o transmitida.

## Recuperación del simulador y persistencia del paquete — 4 dic 2026, 22:43 UTC

La comprobación posterior detectó que el RPC predeterminado `https://sepolia-rollup.arbitrum.io/rpc` respondía a Viem, pero Foundry falló al obtener el estado de la cuenta con `-32000: failed to call backend endpoint`. No se firmó, transmitió ni modificó estado de cadena. Añadí soporte para elegir `ARBITRUM_SEPOLIA_RPC_URL`; solo acepta HTTPS sin credenciales incrustadas y el generador confirma que la cadena remota sea 421614. El mismo endpoint queda guardado en el payload y lo consume el dry-run.

Con `https://arbitrum-sepolia-rpc.publicnode.com`, la preparación y el dry-run finalizaron correctamente en el bloque 335060889. Balance observado: 0.014 ETH de prueba; nonce 0; estimación 7,942,101 gas; límite con margen 9,530,521; coste máximo estimado 0.000381945169126521 ETH de prueba. La transacción conserva valor 0, `issuance_enabled=false`, firma y broadcast en `false`, sin clave de sesión; el bootstrap predicho sigue `0x48f8224E72E2e7Ab60751A6f03bd7CC9c2e905AA`.

Verificación local posterior al cambio: `npm run test:preflight` 4/4 y `forge test` 32/32. El commit `468f5fb0055661673a6d87c14c5ed29787a61968` se publicó en `harden/arbitrum-sequencer-uptime`; GitHub confirma PR #1 abierto, base `main` `9766f66e42d534b43b0815598327d45188041c6c`, head `468f5fb0055661673a6d87c14c5ed29787a61968`. No se fusionó ni se desplegó.

La ventana de Ledger Live observada durante esta revalidación muestra la cuenta `Arbitrum 1` (red principal), no Arbitrum Sepolia. Por eso no se inició firma. Antes de desplegar el demo, la pantalla del dispositivo debe identificar Sepolia (chain ID 421614), el remitente, creación, valor cero, tope de gasto y guardián indicados en el payload. Después se debe verificar el hash con `npm run verify:bootstrap:testnet -- <tx-hash>` y completar el pago/conciliación de extremo a extremo. El ETH de faucet no es ingreso ni tiene valor económico.
