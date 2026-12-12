# Despliegue de prueba

## Ruta vigente para la demo — bootstrap Arbitrum Sepolia

La ruta vigente de la demo es `ArbitrumSepoliaBootstrap`, que crea los contratos necesarios de forma atómica en una sola transacción `CREATE` de Arbitrum Sepolia (chain ID 421614). Sus topes están fijados en 1,000 AJOP y 10,000 AXO, con emisión deshabilitada. Crea el Timelock de 48 horas dentro del mismo despliegue, por lo que no requiere que exista previamente un proponente de Timelock con bytecode. El guardián de prueba es una segunda cuenta derivada del mismo Ledger; no es custodia independiente.

Preparar o simular el despliegue sin firmar ni transmitir:

```powershell
npm run prepare:bootstrap:testnet
.\scripts\run-ledger-bootstrap.ps1
```

El primer comando compila y regenera `secrets/ajolopeso-ledger-session/bootstrap-transaction.json` fuera del repositorio; el segundo ejecuta la simulación Foundry. Ambos son de preparación y no solicitan una firma. El envío de la única transacción de demo se inicia con `.\scripts\run-ledger-bootstrap.ps1 -Broadcast`; el script valida el payload, presenta un resumen y solicita una confirmación explícita antes de abrir Foundry con `--ledger --broadcast`. En el dispositivo se deben verificar red, cuenta, creación de contrato, valor cero y costo máximo de gas. Cancelar si los datos difieren. Esta ruta no crea una clave de sesión ni delega firma futura.

El preflight `npm run preflight:testnet` y el contrato `DeployAjolopeso.s.sol` que aparecen abajo son la ruta configurable anterior. Ese preflight exige un Timelock ya desplegado y las variables `AJOP_*`; no valida el bootstrap atómico. No interpretes su fallo por falta de esas variables como fallo del bootstrap. La orden de pago de 0.001 ETH de prueba es un paso E2E distinto: el despliegue de contratos no la crea ni la liquida. Consulta el estado reciente en [`docs/qa/testnet-live-preflight-2026-11-23.md`](../docs/qa/testnet-live-preflight-2026-11-23.md) y [`OPERATIONS_CHECKPOINT.md`](../OPERATIONS_CHECKPOINT.md).

## Ruta configurable anterior — `DeployAjolopeso.s.sol`

`DeployAjolopeso.s.sol` solo se ejecuta en Arbitrum Sepolia (chain ID 421614). Despliega mocks sin valor, contratos AJOP/AXO y una reserva; no habilita emisión y no contiene una ruta de producción.

## Estado histórico de la ruta configurable — 20-nov-2026

Foundry 1.10.0 está instalado desde el canal oficial en `%LOCALAPPDATA%\AjolopesoFoundry\bin`; el script compiló con solc 0.8.37. No se ejecutaron pruebas ni se enviaron transacciones de contrato. La dirección receptora designada tiene 0.012 ETH de faucet de Arbitrum Sepolia, verificado en [`network-addresses.md`](../docs/network-addresses.md). Para transmitir el despliegue aún se requiere un keystore accesible y recuperable por el operador, `AJOP_TIMELOCK_PROPOSER` con bytecode y un `AJOP_EMERGENCY_GUARDIAN` independiente.

## Ejecución

Prerequisitos: Foundry instalado, endpoint RPC de Arbitrum Sepolia, una cuenta de prueba con ETH de testnet y un keystore cifrado de Foundry cuyo firmante sea `AJOP_DEPLOYER_ADDRESS`. `AJOP_TIMELOCK_PROPOSER` debe ser una multisig/contrato ya desplegado en Arbitrum Sepolia; el preflight y el script rechazan una EOA. El keystore debe estar fuera del repositorio; el comando no recibe ni imprime una llave privada.

En PowerShell, define las variables públicas de configuración solo en la sesión actual (sin guardar `.env` en el proyecto):

```powershell
$env:ARBITRUM_SEPOLIA_RPC_URL = "https://sepolia-rollup.arbitrum.io/rpc"
$env:AJOP_DEPLOYER_ADDRESS = "0x..."
$env:AJOP_TIMELOCK_PROPOSER = "0x..."
$env:AJOP_EMERGENCY_GUARDIAN = "0x..."
$env:AJOP_OPERATOR_ADDRESS = "0x556cA364EA9512fca9E501349630EfF15f16B9a9"
$env:AJOP_LIQUIDITY_TREASURY = "0x..."
$env:AJOP_DEVELOPMENT_TREASURY = "0x..."
$env:AJOP_MAX_SUPPLY = "1000000000000000000000"
$env:AXO_MAX_SUPPLY = "10000000000000000000000"
$env:AJOP_MAX_PRICE_AGE = "86400"
npm run preflight:testnet
npm run compile:solidity
forge script script/DeployAjolopeso.s.sol:DeployAjolopeso `
  --rpc-url $env:ARBITRUM_SEPOLIA_RPC_URL `
  --account "ajop-testnet" `
  --sender $env:AJOP_DEPLOYER_ADDRESS `
  --broadcast
```

`ajop-testnet` es el alias local del keystore cifrado que Foundry debe tener previamente; el alias no es la llave. Sustituye todas las direcciones `0x...` por direcciones propias de testnet, separadas según los controles descritos abajo. Los topes del ejemplo equivalen a 1,000 AJOP y 10,000 AXO, solo para demo. El script y la cadena rechazan cualquier red distinta a Arbitrum Sepolia. Esta operación sí publica contratos y consume ETH de prueba, pero no deposita ni mueve fondos de valor real.

El script despliega un `TimelockController` de 48 horas. La multisig indicada como `AJOP_TIMELOCK_PROPOSER` puede programar cambios y cancelarlos; cualquiera puede ejecutar una operación solo cuando vence el retraso. El propio timelock administra sus roles, sin una llave administradora externa. El preflight no firma ni transmite datos: valida la configuración, confirma que el endpoint es Arbitrum Sepolia, verifica que el proponente tenga bytecode y revisa que el deployer tenga saldo distinto de cero. No puede garantizar que alcance para pagar el gas de todos los contratos. El alias de Foundry y `AJOP_DEPLOYER_ADDRESS` deben resolver a la misma cuenta; confírmalo con `cast wallet address --account ajop-testnet` antes del broadcast.

Después del broadcast, verifica en Arbiscan Sepolia que cada dirección tiene bytecode, inspecciona roles/tesorerías y confirma `issuanceEnabled == false`. Registra las direcciones y hashes de transacción en `docs/network-addresses.md` y configúralas en la PWA; no registres claves, frases semilla ni contraseñas. Si el deploy sale incompleto o falla una transacción de configuración, no uses ninguna de las direcciones parciales: diagnostica y despliega una instancia limpia.

## Configuración requerida

- `ARBITRUM_SEPOLIA_RPC_URL`: endpoint HTTPS de testnet.
- `AJOP_DEPLOYER_ADDRESS`: dirección que corresponde a la cuenta usada por Foundry para firmar. El deployer tiene permisos administrativos temporales mientras conecta los contratos.
- `AJOP_TIMELOCK_PROPOSER`: multisig/contrato ya desplegado en Arbitrum Sepolia. Recibe el rol de proponente/cancelador del timelock; no recibe directamente los roles administrativos de los tokens.
- `AJOP_EMERGENCY_GUARDIAN`: dirección independiente del deployer, proponente, operador y tesorerías. Solo puede pausar emisión; no puede reactivarla.
- `AJOP_OPERATOR_ADDRESS`: debe coincidir con la dirección de operador fijada en el script.
- `AJOP_LIQUIDITY_TREASURY` y `AJOP_DEVELOPMENT_TREASURY`: tesorerías distintas, ambas diferentes del operador.
- `AJOP_MAX_SUPPLY` y `AXO_MAX_SUPPLY`: topes expresados en unidades de 18 decimales.
- `AJOP_MAX_PRICE_AGE`: antigüedad máxima del feed simulado, en segundos.

No guardar llaves privadas, frases semilla ni archivos `.env` en el repositorio. Configurar el firmante local en Foundry y verificar que su dirección corresponda a `AJOP_DEPLOYER_ADDRESS`. El contrato asigna el último precio aceptado del feed al desplegar y bloquea emisión, redención y cotizaciones si el precio cambia más de 10%; `SALE_ADMIN_ROLE` puede aceptar un precio nuevo después de verificarlo fuera de cadena. En esta demo, administración y venta quedan bajo el timelock de 48 horas. La pausa de emergencia inmediata queda separada y no puede reabrir emisión.

La llamada de prueba crea y configura contratos; no llama `setIssuanceEnabled(true)`, no fondea una reserva y no crea un pool. El administrador de vesting queda ligado al deployer solo para la configuración única de `packageSale`, que el script completa antes de terminar. No reutilizar esta configuración para mainnet.

Para preparar o simular sin publicar, el generador usa `https://sepolia-rollup.arbitrum.io/rpc` por defecto. Si ese proveedor falla, `ARBITRUM_SEPOLIA_RPC_URL` permite seleccionar otro endpoint **HTTPS de solo lectura**; el generador comprueba que el `chainId` remoto siga siendo `421614`, rechaza URLs con credenciales incrustadas y guarda el endpoint exacto en el payload. La simulación de Foundry consume ese mismo endpoint. No exportes una URL que contenga una clave de proveedor a registros o informes.


## Actualización de verificación — 4 dic 2026

La nota de estado anterior describe el corte inicial. En la fuente local aislada `tmp/arbitrum-sequencer-hardening`, el generador ahora usa el artefacto Foundry exacto de la simulación. `npm run test:preflight` pasa 4/4 y `forge test` pasa 32/32. El dry-run de `scripts/run-ledger-bootstrap.ps1` terminó sin `--broadcast`. El verificador postdespliegue pasó contra un Anvil local y efímero; ninguna transacción fue enviada a Sepolia. El hash verificado, los parámetros, el estado unsigned y los gates pendientes están documentados en [`docs/qa/arbitrum-bootstrap-foundry-dry-run-2026-12-04.md`](../docs/qa/arbitrum-bootstrap-foundry-dry-run-2026-12-04.md). No se desplegó contrato en testnet y este resultado no completa el pago E2E.

Después del broadcast de testnet, se puede comprobar el recibo completo y los roles/estados públicos con `npm run verify:bootstrap:testnet -- 0x<TX_HASH>`. El verificador solo consulta Arbitrum Sepolia y falla si la transacción no es una creación exitosa del operador, falta alguno de los diez contratos, cambian los caps de demo, la gobernanza o los roles, o la emisión no sigue desactivada. No ejecutar para producción.
