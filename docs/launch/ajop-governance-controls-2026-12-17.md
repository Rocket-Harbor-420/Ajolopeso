# Ajolopeso: distribución, gobernanza y liquidez

Estado al 17 de diciembre de 2026. Candidato local sin despliegue ni fondos reales. Los contratos se encuentran en `src/governance/AjopGovernedDistribution.sol` y `src/governance/AjopLiquidityManager.sol`. La propuesta anterior preacuñada se conserva aparte.

## Reglas económicas

- Máximo acumulado absoluto de 42 000 000 000 000 AJOP. Se emite inicialmente el 5 % al operador. El resto se emite con compras a 100 AJOP por unidad nominal de USDC o USDT admitida.
- Compra externa. El 50 % va a la tesorería administrada, el 25 % al fondo de desarrollo DAO y el 25 % al gestor de liquidez. El residuo del redondeo en unidades mínimas se asigna a tesorería.
- Compra financiada por la DAO. El 100 % del pago va a tesorería. No se repite el reparto de la compra externa. La emisión al beneficiario cuenta en el mismo máximo absoluto.
- La tesorería recibe fondos administrables por sus responsables. El comprador carece de derecho de redención directa. No se promete un suelo de precio o capitalización.
- El staking de voto dura al menos 365 días y no genera intereses ni recompensas. Una posición sin capacidad utilizada puede retirarse antes con una cuota del 50 % del principal en AJOP a tesorería, redondeada hacia arriba. No se permite retirar una posición con capacidad utilizada antes del vencimiento. Al vencimiento se recupera el principal, una vez liquidados los votos pendientes.

## Gobernanza

El beneficiario, activo, importe y hash de descripción identifican cada propuesta. Se exige un respaldo favorable de cuatro veces los AJOP solicitados y más votos a favor que en contra. La duración de la votación es un parámetro del despliegue. La capacidad usada se consume durante la vida de la posición hasta su vencimiento. Tras retirar y volver a bloquear, se inicia otro periodo de 365 días. Esta restricción de retiro anticipado para posiciones usadas impide reutilizar su respaldo antes del vencimiento.

La aprobación reserva presupuesto y capacidad de emisión para evitar comprometer dos veces los mismos recursos. Una aprobación caduca 30 días después del cierre de votación. La caducidad libera las reservas. Cada voto se liquida mediante `settleVote`. Los votos contrarios y los de propuestas rechazadas o caducadas recuperan capacidad.

## Liquidez

El gestor recibe el 25 % de cada compra externa. Para aportar a un pool AJOP/stablecoin necesita también AJOP existentes. El operador puede transferir al gestor parte de su asignación inicial del 5 %, o cualquier titular puede aportar AJOP que ya posea. No existe acuñación gratuita para liquidez.

La puesta en marcha requiere desplegar primero el gestor con un router verificado y un destinatario fijo de los tokens LP. Después se despliega la venta con el gestor como receptor de liquidez, se vincula la venta una sola vez con `bindSale` y se dota al gestor de AJOP. El propietario puede inicializar un pool vacío con `seed` a la tasa nominal. Para ello también necesita stablecoins previamente recibidas o aportadas al gestor.

Las compras posteriores intentan añadir automáticamente ambos activos a un pool existente mediante la interfaz de Uniswap V2. Si faltan AJOP, no existe un pool adecuado, falla el router o el precio queda fuera del rango, la compra permanece válida y los activos quedan en el gestor. Cualquier persona puede reintentar con `process`. El gestor limita el importe por operación, verifica que la relación del pool esté dentro del 5 % de la referencia nominal y usa un mínimo de ejecución del 99 % de los importes deseados. Los tokens LP se entregan al destinatario fijo configurado. Su control y posibles retiros dependen de ese destinatario.

Estos controles usan las reservas del pool como referencia local. Son vulnerables a manipulación del precio dentro del rango permitido y a pérdidas de liquidez. Antes de producción se necesita definir y validar una política de precios, límites de aportación, custodia de LP y protección frente a transacciones de manipulación. La ruta automática usa un límite de gas y puede diferirse. El código no intercambia stablecoins por AJOP ni opera sin saldo de ambos activos.

## Política de tesorería propuesta

Separar la tesorería operativa del fondo DAO y de las posiciones LP. Para la tesorería, usar una multifirma controlada por responsables identificados, con presupuestos por periodo, registro público de movimientos y aprobación adicional para gastos fuera del presupuesto. Mantener una reserva operativa líquida y valorar compromisos antes de invertir excedentes. Las reglas de gasto y firmantes aún deben configurarse en una cartera o contrato de tesorería independiente. La venta solo conoce su dirección de destino.

El 50 % recibido puede fortalecer la capacidad de financiación del proyecto. Su saldo no crea un suelo garantizado de capitalización de mercado. La capitalización depende del precio y de la oferta circulante. El dinero de compras DAO es una transferencia interna y no financiación externa nueva.

Fuentes consultadas
- Uniswap, gobernanza https://developers.uniswap.org/docs/ecosystem/governance/overview
- Uniswap, proceso https://developers.uniswap.org/docs/ecosystem/governance/governance-process
- Aave, gobernanza https://aave.com/docs/ecosystem/governance
- Aave, propuesta histórica de gestión de activos https://governance.aave.com/t/aave-asset-management-guidelines/5600
- Uniswap V2, aportación https://developers.uniswap.org/docs/protocols/v2/guides/providing-liquidity
- Uniswap V2, direcciones de despliegue https://developers.uniswap.org/docs/protocols/v2/deployments
- CoinMarketCap, oferta y capitalización https://support.coinmarketcap.com/hc/en-us/articles/360043396252-Supply-Circulating-Total-Max

## Verificación y límites

Pruebas locales en `test/governance/ajop-governed.test.mjs` y `test/governance/MockV2.sol`. Cinco casos aprobados en Ganache con tokens y router simulados. Cubren reparto, compra DAO, reserva de voto, penalización, vencimiento, máximo absoluto y aportación de ambos activos con reintento. La compilación de estas pruebas usa optimizer y viaIR para Shanghai.

Con dependencias del repositorio y Ganache 7.9.2 disponibles, ejecutar `node --test test/governance/ajop-governed.test.mjs`. Se puede indicar una instalación existente mediante `AJOP_GANACHE_MODULE`.

No se ha probado contra el router real de Base ni se ha efectuado un despliegue. Quedan pendientes las direcciones oficiales de activos para la red, las direcciones y firmantes de tesorería y LP, el presupuesto de despliegue, los parámetros de precio y la revisión jurídica aplicable. El contrato inicia pausado. Las pruebas locales no constituyen una auditoría independiente.
Para reproducir desde una copia limpia, instalar las dependencias del repositorio con `npm ci --ignore-scripts --no-audit` y añadir Ganache 7.9.2 solo al entorno local con `npm install --no-save --package-lock=false --ignore-scripts --no-audit ganache@7.9.2`. Después ejecutar la prueba indicada. La versión de Ganache es una dependencia de desarrollo para este ensayo.