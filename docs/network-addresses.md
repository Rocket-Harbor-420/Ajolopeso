# Referencias de contratos de red

Direcciones de referencia contrastadas con la documentación oficial y con bytecode en RPC el **25 de octubre de 2026**. No se usan para desplegar contratos Ajolopeso en mainnet. Volver a validarlas inmediatamente antes de una integración; los nombres/símbolos no prueban que un contrato sea canónico.

## Producción prevista: Arbitrum One

| Componente | Dirección | Fuente primaria |
|---|---|---|
| Chain ID | `42161` | [USDT0 Deployments](https://docs.usdt0.to/technical-documentation/deployments) |
| USDT0 Token | `0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9` | [USDT0 Deployments](https://docs.usdt0.to/technical-documentation/deployments) |
| Uniswap v3 Factory | `0x1F98431c8aD98523631AE4a59f267346ea31F984` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |
| Uniswap v3 QuoterV2 | `0x61fFE014bA17989E743c5F6cB21bF9697530B21e` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |
| Uniswap SwapRouter02 | `0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |
| Uniswap Universal Router | `0xa51afafe0263b40edaef0df8781ea9aa03e381a3` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |

Uniswap describe Universal Router como el punto de entrada actualmente preferido; la PWA existente sigue usando SwapRouter02, que también figura en su tabla oficial y cuya dirección tiene bytecode. La app no se ha migrado a Universal Router. USDT0 incorpora riesgo del activo y de interoperabilidad LayerZero. Los contratos de reserva de este repositorio aceptan cualquier ERC-20 de seis decimales; la dirección de producción no está fijada en el contrato ni en el script de testnet.

## Prototipo: Arbitrum Sepolia

| Componente | Dirección / configuración | Fuente |
|---|---|---|
| Chain ID | `421614` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |
| RPC usado por la app | `https://sepolia-rollup.arbitrum.io/rpc` | Endpoint público de prueba; puede cambiar o limitar acceso |
| Uniswap v3 Factory | `0x248AB79Bbb9bC29bB72f7Cd42F17e054Fc40188e` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |
| Uniswap v3 QuoterV2 | `0x2779a0CC1c3e0E44D2542EC3e79e3864Ae93Ef0B` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |
| Uniswap SwapRouter02 | `0x101F443B4d1b059569D643917553c771E1b9663E` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |
| Uniswap Universal Router | `0x4A7b5Da61326A6379179b40d00F57E5bbDC962c2` | [Uniswap v3 Arbitrum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments) |
| Reserva y mUSDT0 | Direcciones creadas al ejecutar el script de Sepolia | [DeployAjolopeso.s.sol](../script/DeployAjolopeso.s.sol) |

La consulta `npm run verify:network-references` comprobó bytecode para las direcciones listadas de Uniswap en ambas redes y para USDT0 en Arbitrum One; confirmó 6 decimales en USDT0 y habilitación de los fee tiers 500, 3000 y 10000 en ambos factories. La consulta es solo lectura, no una auditoría de bytecode ni una prueba de swaps. En testnet el token de reserva de Ajolopeso es un mock con faucet y el feed es manual. No corresponden a USDT0 productivo ni aportan valor económico.

## Estado de despliegue Ajolopeso — consulta 20-nov-2026 08:52 UTC

- RPC público: `https://sepolia-rollup.arbitrum.io/rpc`; chain ID `421614`; bloque consultado `331004005`.
- Dirección EVM designada para el operador: `0x556cA364EA9512fca9E501349630EfF15f16B9a9`; saldo `0.012 ETH` de Arbitrum Sepolia, recibido desde un faucet de prueba; nonce `0`, sin bytecode en esa dirección.
- Transacción del faucet: [`0x0542a7e2f2c7379a8233d9937c5ada2d525de5397b07557ebbb199955199ce1a`](https://sepolia.arbiscan.io/tx/0x0542a7e2f2c7379a8233d9937c5ada2d525de5397b07557ebbb199955199ce1a); recibo exitoso en bloque `331001091`. Es gas de testnet sin valor económico y **no es ingreso, capital ni reserva**.
- No hay direcciones de contratos Ajolopeso ni hashes de despliegue registrados. Los contratos, la reserva y el pool no están desplegados.
- Esta observación no es una auditoría ni cubre otros firmantes. No usar wallets o fondos de terceros para completar el despliegue.

## Estado adicional de despliegue — consulta 20-nov-2026 10:23 UTC

RPC https://sepolia-rollup.arbitrum.io/rpc, bloque 331024087, chain ID 421614:

- La dirección EVM del operador 0x556cA364EA9512fca9E501349630EfF15f16B9a9 conserva 0.012 ETH de testnet, nonce 0 y no tiene bytecode.
- El payer temporal 0xd3359a7902D174E9446CdbDC58805D5200C66059 tiene 0.010 ETH de testnet, nonce 0. El faucet transfirió esos tokens en [0xd52df509f36dce7c32655f7e441b1315f12f745a80c2b349922e2ae7bc039908](https://sepolia.arbiscan.io/tx/0xd52df509f36dce7c32655f7e441b1315f12f745a80c2b349922e2ae7bc039908), recibo exitoso en bloque 331020825.
- Ambos saldos son testnet sin valor económico. No son financiación, ingreso ni reserva.
- No hay bytecode de contratos Ajolopeso en la dirección del operador ni transacción de despliegue registrada.

## Transacción de demo preparada — consulta 20-nov-2026 10:43 UTC

- Ledger Live mostró la cuenta secundaria `Ethereum 2` con dirección `0x1C4A9C99a076F8220529DEf180b3C128d1538584` (EIP-55 normalizada: `0x1c4a9c99A076F8220529DeF180b3C128D1538584`). El operador confirmó que debe usarse el Nano X y autorizó esta cuenta como guardián solo de testnet. La dirección todavía debe verificarse en la pantalla física del Ledger antes de firmar. Comparte el dispositivo y la recuperación con el operador, así que no es independencia de custodia.
- Se compiló `ArbitrumSepoliaBootstrap.sol` y se produjo una única transacción CREATE sin firmar para el operador. `eth_estimateGas` en el bloque `331028440` devolvió `7,929,888`; se preparó un límite de `9,515,866` y un coste máximo estimado de `0.0002294998498416 ETH` de prueba. Saldo: `0.012 ETH`; nonce: `0`. No se firmó ni transmitió.
- Dirección predicha del bootstrap: `0x48f8224E72E2e7Ab60751A6f03bd7CC9c2e905AA`. Timelock: `0x798e7792473B22d886B74a30F353a119C61a9797`. Tesorerías recuperables controladas por operador: liquidez `0x2367e175C2f77523C53C55f664823b977fd47576`, desarrollo `0x9D006cFa632418B1ff95af04d1c931aBf09C9765`. Las predicciones dependen de que nonce/orden de creación sigan iguales.
- AJOP, AXO, mocks, vesting y reserva se crearían en la misma transacción. Suministro demo máximo: 1,000 AJOP y 10,000 AXO; antigüedad máxima de precio 86,400 s; emisión apagada. El initcode usa 39,537 bytes. No es una auditoría ni aprobación de producción.
- El payload y su hash constan en `C:\Users\ID140\Desktop\CODE\WorkMap\secrets\ajolopeso-ledger-session\bootstrap-transaction.json`; manifiesto y pasos manuales en `C:\Users\ID140\Desktop\CODE\WorkMap\secrets\ajolopeso-ledger-session\transaction-plan.json`. Son artefactos unsigned, sin claves o frases semilla.
