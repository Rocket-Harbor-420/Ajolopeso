# Arquitectura y estructura del repositorio

## Componentes

```text
src/Ajolopeso.sol                         # AJOP: emisión/quema solo por reserva
src/AjolopesoReserve.sol                  # Reserva USDT0, feed MXN, redención y fondos del paquete
src/Axolote.sol                           # AXO con suministro máximo
src/AxoloteVesting.sol                    # Vesting opcional 3/6/12 meses
src/testnet/ArbitrumSepoliaMocks.sol       # mUSDT0 de faucet y feed manual, solo testnet
script/DeployAjolopeso.s.sol              # Despliegue limitado a Arbitrum Sepolia
test/Ajolopeso.t.sol                      # Invariantes de reserva y economía
wallet-pwa/src/dex.js                     # Lectura/cotización/swap en Uniswap v3 Sepolia
wallet-pwa/src/dex-logic.js               # Cálculo de precio, impacto y puerta de profundidad
wallet-pwa/test/dex-logic.test.js         # Tests unitarios del cálculo/gate del DEX
server/                                   # API de pedidos, almacenamiento y verificación de recibos
sdk/                                      # Pago ERC-20, intención EIP-712, QR/NFC y colas offline
docs/recursive-goal.md                    # Meta raíz, descomposición y puertas de salida
```

## Límites y flujo de fondos

- AJOP se emite contra el contrato de reserva y se quema al redimir. La reserva requiere una cobertura inicial de 120% y no contiene función de retiro.
- El oráculo tiene un circuito de desviación del 10% frente al último precio aceptado. `SALE_ADMIN_ROLE` puede reconocer un nuevo valor después de revisarlo. El script Sepolia entrega administración y venta a un `TimelockController` de 48 horas, propuesto por una multisig/contrato; cualquiera puede ejecutar tras el plazo. Un guardián independiente puede pausar emisión de inmediato, pero no reanudarla.
- El paquete distribuye MXN $1.20 equivalentes a reserva, $0.25 al operador, y divide el resto del componente AXO entre tesorería LP y desarrollo. Las direcciones LP y desarrollo son separadas de la reserva.
- El script Arbitrum Sepolia despliega un token de prueba mUSDT0 y un feed FX manual. Ninguno es dinero real. Emisión queda deshabilitada.
- La PWA consulta Uniswap v3 con factory/quoter/router oficiales de Arbitrum Sepolia. Configura contratos manualmente luego de desplegar. Muestra reserva, precio spot, saldos del pool y progreso de liquidez. Bloquea sus cotizaciones/swaps si emisión está cerrada, el feed salta más de 10%, no hay pool inicializado o el impacto para MXN $100 excede 1%; repite las comprobaciones antes de firmar. Esta puerta de app no es un control on-chain de Uniswap.
- El API de comercio verifica pagos en Arbitrum Sepolia, pero no está hospedado ni conectado a una base/RPC de producción. Los recibos en cadena, no la app, son evidencia de liquidación.
- Las intenciones offline son firmas pendientes; nunca confirman saldo o pago.

## Despliegue y estado

Arbitrum Sepolia (chain ID 421614) es la única red permitida por el script. No hay script de mainnet. La multisig proponente debe existir en Sepolia y el operador debe tener gas de testnet para desplegar el timelock y los mocks. El token de prueba, los contratos, la app de intercambio y el servicio de comercio no están desplegados. El DEX real depende de financiación de reserva, gas y capital LP aparte; un subsidio de gas traslada el gasto al patrocinador.
