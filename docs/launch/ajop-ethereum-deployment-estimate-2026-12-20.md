# AJOP · Estimación de creación en Ethereum

Consulta de solo lectura del 20 de diciembre de 2026, alrededor de las 09:21 UTC.
Ethereum mainnet, chain ID 1. Este documento compara una vía técnica. La red y el gasto siguen sujetos a decisión del operador.

## Activos y dependencias consultados

| Recurso | Dirección |
|---|---|
| USDC | `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` |
| USDT | `0xdAC17F958D2ee523a2206206994597C13D831ec7` |
| Uniswap V2 Router | `0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D` |

Se comprobó código en las tres direcciones y seis decimales en ambos activos.
Las direcciones coinciden con las publicadas por [Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses), [Tether](https://tether.to/en/supported-protocols/) y [Uniswap](https://developers.uniswap.org/docs/protocols/v2/deployments).
Tether advierte que su USDT de Ethereum no devuelve un booleano en transferencias. El candidato utiliza SafeERC20.

## Coste orientativo de dos creaciones

Los RPC de PublicNode y Cloudflare devolvieron el bloque 26670659 y un precio observado de 70 837 509 wei por gas. Se añadió un margen del 20 % al gas estimado.

| Operación | Gas estimado | Límite con margen | Coste al precio observado |
|---|---:|---:|---:|
| Gestor de liquidez | 1 329 171 | 1 595 006 | 0.000112986251880054 ETH |
| Distribución AJOP | 2 279 651 | 2 735 582 | 0.000193781814545238 ETH |
| Total | | | **0.000306768066425292 ETH** |

La simulación emplea direcciones de control sintéticas, un receptor provisional de liquidez, siete días de votación y un límite ilustrativo de 1 000 unidades por llamada. No incluye vinculación, aportaciones de inventario, creación de pools, activación ni operaciones posteriores. Los costes varían con el precio del gas y los argumentos reales. No se firmó ni difundió ninguna transacción.

## Reproducción

Con las dependencias del repositorio instaladas, ejecutar `node scripts/estimate-ajop-governed-ethereum-readonly.mjs --from=0xDIRECCION_PUBLICA` desde la raíz. Sustituir el argumento por una dirección EVM válida. El resultado identifica las fuentes, hashes de código, bloques y estimaciones. El script solo consulta métodos RPC de lectura.

El contrato candidato sigue pausado al crearse. El despliegue exige confirmar red, roles, presupuesto autorizado y mecanismo de firma. La liquidez requiere AJOP y stablecoins disponibles. Un contrato creado aún no acredita un mercado operativo.
