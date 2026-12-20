# AJOP · emisión progresiva y bloqueo del equipo

Estado de revisión al 20 de diciembre de 2026. Código candidato local, sin despliegue ni venta activa.

## Regla de distribución

El suministro máximo es 42,000,000,000,000 AJOP. Al crear el token se acuña el 10% del máximo, dividido en 5% transferible para el operador y 5% depositado en una bóveda inmutable para el beneficiario del equipo. El 90% restante se acuña únicamente al pagar compras en USDC nativo de Base.

La bóveda del equipo permite liberar su asignación una sola vez cuando el suministro total llega al máximo y existe una venta vinculada. Cualquier persona puede ejecutar la liberación, pero los tokens van exclusivamente al beneficiario fijado al crear la bóveda. Una pausa, una venta con baja demanda o un cierre comercial anticipado no liberan el 5%. Si nunca se vende el 90% completo, la asignación queda bloqueada indefinidamente. No existe retiro administrativo ni liberación por fecha.

## Direcciones confirmadas

El operador confirmó Base 3 de Ledger, `0xE731C2f3dcd2BDd4A4aD3f48BC56bF52eB3D1c4A`, para el 5% desbloqueado y como beneficiaria del 5% bloqueado. La primera asignación llega directamente a Base 3 al crear el token. La segunda permanece en la bóveda hasta completar toda la distribución. Cada una equivale a 2,100,000,000,000 AJOP.

Base 2, `0x1C4A9C99a076F8220529DEf1B0b3C128d1538584`, recibirá las posiciones LP. Base 1, `0x556cA364EA9512fca9E501349630EfF15f16B9a9`, será propietaria de la venta. Las direcciones se leyeron en Ledger Wallet. No se ha realizado una acuñación ni un despliegue.

El registro de parámetros está en [ajop-launch-decisions-2026-12-20.json](ajop-launch-decisions-2026-12-20.json). El nombre técnico `operatorRecipient` del contrato identifica el destino del 5% desbloqueado. Quedan por confirmar la duración de votación, la demora y el cuórum.

## Componentes

- `AjolopesoProgressive` fija el máximo y permite vincular una sola venta. Solo esa venta puede acuñar.
- `AjopTeamDistributionVault` custodia el 5% del equipo hasta completar la distribución.
- `BaseUsdcAjopProgressiveSale` comienza pausada y cobra USDC nativo de Base. La tasa del escenario es 100 AJOP por USDC. La compra, asignación y emisión son atómicas.
- `AjopUsdcProceedsVault` asigna el importe bruto en 50% de tesoro permanente, 25% de liquidez y 25% de presupuesto.
- `AjopStakedBudgetVault` exige aprobación por voto, capacidad disponible y bloqueo durante 365 días de cuatro veces el equivalente en AJOP de lo solicitado. La conversión usa la tasa fija de configuración y redondea hacia arriba.
- `AjopLiquidityManager` intenta aportar liquidez mediante un router V2 y deja importes pendientes cuando falla. Requiere inventario AJOP adicional.

## Limitaciones y decisiones de lanzamiento

La venta entrega a compradores todo el 90% pendiente. Si el 25% del USDC se dedica a liquidez al mismo precio, para la venta completa haría falta hasta otro 22.5% del suministro en AJOP. El máximo no permite acuñarlo adicionalmente. Hay que resolver el origen del inventario mediante compras o aportaciones voluntarias, o cambiar explícitamente la distribución o el mecanismo de liquidez. La cola no crea inventario.

El gestor candidato procesa la parte de USDC pendiente cubierta por el inventario AJOP disponible. El saldo restante sigue registrado en la cola y puede reintentarse tras una aportación voluntaria. La ejecución conserva los límites de precio y el destinatario LP configurados. Un fondo de liquidez con precio incompatible puede mantener el importe en espera. La prueba local de inventario parcial usa un router simulado y no acredita liquidez en Base.

Antes de crear el sistema se necesitan el cuórum, la duración de votación y la demora de ejecución aprobados. Hay que revisar el router, la política de liquidez, el alcance legal y el presupuesto completo de despliegue y activación antes de abrir ventas. Las tasas de escenario no son una garantía de precio o rentabilidad.

## Secuencia y evidencia

`AjopProgressiveLaunchCoordinator` permite dos pasos. Su creación instala únicamente el coordinador y un desplegador auxiliar. No crea el token, no acuña y no abre la venta. Una llamada posterior del operador a `launch` crea y vincula los contratos, acuña el 10% inicial y deja la venta pausada. Requiere parámetros explícitos y gas adicional. La activación es otra acción del propietario de la venta.

`node scripts/prepare-ajop-coordinator-handoff.mjs OPERADOR DEPLOYER` consulta dos RPC HTTPS de Base y prepara una transacción sin firma para el primer paso. Las variables `BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL` deben indicar proveedores distintos. La cotización vence a los cinco minutos. El script nunca firma ni transmite. Un despliegue del coordinador no acredita que el token esté lanzado.

`scripts/prepare-ajop-progressive-deployment.mjs CONFIG.json` produce un escenario alternativo de creaciones y vinculaciones sin firmar. Requiere parámetros públicos y no estima gas. No mezclar esa secuencia con la del coordinador. Nunca introducir claves ni semillas en la configuración.

`node scripts/prepare-ajop-coordinator-launch.mjs COORDINADOR DECISIONES.json` codifica la llamada posterior a `launch` para revisión. Rechaza roles o parámetros pendientes. No firma ni envía y no acredita que exista el coordinador. Antes de presentar la llamada al Ledger se deben verificar el contrato desplegado, el propietario, la simulación y el coste total.

Las pruebas Foundry de `AjolopesoProgressive`, `AjopStakedBudgetVault` y `AjopProgressiveLaunchCoordinator` cubren emisión, bloqueo y liberación, gobierno y creación pausada. Son pruebas locales. No prueban una auditoría independiente, una venta real o un despliegue mainnet.
