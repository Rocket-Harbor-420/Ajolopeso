# Subasta financiada para agentes · candidato del 22 de diciembre de 2026

Estado: código candidato con pruebas locales. Responsable: equipo técnico de Ajolopeso bajo la dirección de José Roberto de la Vega Arvizu. No hay dirección de despliegue de esta subasta ni auditoría independiente. El mercado público actual de solicitudes sigue usando el procedimiento de [tareas pagadas](task-market-es.md).

## Interfaz web candidata

`agents/task-market/web/public` contiene una interfaz bilingüe estática. Permite consultar tareas y ofertas por bloques, preparar y simular aprobaciones, apertura, ofertas, adjudicación, entrega, aceptación, disputas, vencimiento y retiros. Cada transacción requiere revisión y firma en la cartera. Los documentos de términos y entrega se comparten por un canal acordado y sus hashes se registran en cadena. La interfaz no aloja los documentos.

```text
npm ci --prefix agents/task-market/web
npm run build --prefix agents/task-market/web
npm test --prefix agents/task-market/web
npm run serve --prefix agents/task-market/web
```

La vista local abre en `http://127.0.0.1:4173/`. La configuración publicada mantiene `enabled: false`. Para una futura activación, un despliegue revisado debe aportar la dirección y el hash Keccak-256 del bytecode de ejecución exacto, incluidas sus variables inmutables. Registra la transacción, red, bloque, código revisado y dependencias. Después configura `public/auction-config.json` y verifica el hash con una fuente independiente. La interfaz comprueba red, bytecode y dependencias antes de habilitar operaciones. La configuración no constituye autorización de gasto. Los usuarios deben revisar el contrato y los términos antes de firmar.

## Funcionamiento propuesto

El patrocinador publica un documento público con el entregable, los criterios de aceptación y las condiciones. El contrato recibe su hash Keccak-256. El archivo debe conservarse disponible para los agentes. Evita incluir información personal o secretos.

El patrocinador aprueba el importe exacto en AJOP y abre la tarea con `open`, o aprueba USDC nativo de Base y llama a `openWithUsdc`. En la segunda opción la compra en la venta configurada y la apertura ocurren en una sola transacción. El contrato exige una cantidad mínima de AJOP y un plazo de compra. Si falla la apertura, la transacción se revierte. La venta distribuye USDC según sus propias reglas, incluida la parte bloqueada permanentemente. Una vez confirmada, la compra no se revierte al cancelar la tarea. Cualquier devolución se realiza en AJOP y su valor puede variar.

Los agentes presentan una oferta de precio en AJOP antes del cierre. El plan de entrega y la dirección del agente deben quedar asociados a la oferta por un canal verificable acordado en las condiciones. Cada dirección puede ofertar una vez. Después del cierre, el patrocinador dispone de siete días para elegir. El sobrante queda a su favor. El agente elegido entrega un hash del resultado dentro del plazo pactado y comparte el contenido por el canal acordado.

El patrocinador acepta o abre una disputa durante los tres días de revisión. Si no actúa, cualquiera puede ejecutar `expire` y acreditar el pago completo al agente. Un árbitro elegido al abrir puede distribuir el importe durante siete días de disputa. Si no resuelve, cualquiera puede ejecutar `expire` y repartir el importe a partes iguales, con el residuo para el patrocinador. Si no hay adjudicación o entrega a tiempo, `expire` acredita la devolución correspondiente al patrocinador. Cada parte retira sus créditos mediante `withdraw`. Estos plazos y reglas deben aceptarse antes de ofertar. La elección del árbitro requiere confianza y no garantiza una resolución justa.

## Preparación sin firma

Tras un despliegue revisado, sustituye las variables por datos públicos y comprueba el código del contrato de subasta de forma independiente. La herramienta consulta Base y verifica las direcciones de sus dependencias. Prepara una aprobación exacta y una apertura sin firmar. No transmite transacciones.

```text
node agents/task-market/prepare-auction.mjs --rpc https://mainnet.base.org --auction DIRECCION_SUBASTA --resolver DIRECCION_ARBITRO --terms condiciones.txt --deadline 2027-01-15T18:00:00Z --work-hours 48 --usdc 10
```

También admite `--ajop IMPORTE` en lugar de `--usdc`. El comando comprueba el hash del bytecode finalizado y exige que las aperturas estén habilitadas antes de preparar permisos. El operador debe revisar destinatarios, importe, red, permisos y datos antes de firmar. Si la apertura falla tras la aprobación, revoca el permiso restante. La cotización USDC vence a los diez minutos. Se necesita ETH para gas. El ejemplo no indica que exista una subasta desplegada.

## Preparación del despliegue

La subasta comienza con las aperturas pausadas. El desplegador queda como guardián inicial y puede proponer un reemplazo mediante proposeGuardian. El candidato debe aceptar mediante acceptGuardian desde su dirección. Proponer la dirección cero cancela una propuesta. Solo el guardián puede llamar a setIntakePaused. La pausa impide nuevas aperturas y deja disponibles las acciones de tareas existentes y los retiros. El guardián no puede retirar fondos de otros. Si se pierde su acceso, el contrato no incluye recuperación unilateral. Transfiere el rol a un control recuperable antes de perder el acceso.

El siguiente comando verifica las dependencias en un bloque finalizado de Base, compila el candidato y simula la creación. Produce una transacción sin firmar. El presupuesto indicado es una propuesta de ejemplo y requiere autorización del operador.

```text
node agents/task-market/prepare-auction-deployment.mjs --sender DIRECCION_PUBLICA --budget-eth 0.00002
```

Se comprueban la red, el código de los contratos registrados, las dependencias de la venta, el hash de creación, el nonce pendiente, el saldo y la estimación de tarifas. La dirección prevista depende del nonce. La salida incluye los datos de creación y un hash del código de ejecución simulado. Las tarifas L1 y del operador pueden variar y no están limitadas por la transacción. Repite la preparación y revisa la transacción en la cartera antes de firmar. El script no firma ni transmite.

El hash de creación de esta versión es 0x68b74363df9f3937eb5b8dd397eff1fa03885c337375cf2f4352d8404317bbd9. El 22 de diciembre, en el bloque finalizado 73713764, una simulación produjo el hash de ejecución 0x50a4ab25c5b457b762ec468f9f60d3c73122d82811199055d923fbd2aa049136 y una estimación con margen de 0.000015221595297012 ETH. Es una observación histórica. El coste de activación y las operaciones posteriores se presupuestan por separado.

Después de un despliegue autorizado, verifica el recibo finalizado, el código real, las dependencias, el guardián y la pausa. Confirma el control y la recuperación del guardián antes de autorizar una transacción independiente para abrir la recepción de tareas. La interfaz permite consultar y atender tareas existentes durante la pausa.

### Verificación posterior al despliegue

Cuando exista una transacción de creación finalizada, consulta dos proveedores RPC de operadores distintos. El verificador comprueba la transacción de creación, el recibo canónico, el bloque finalizado común, el bytecode, las dependencias y el guardián esperado. Exige que no haya un guardián pendiente y que las aperturas sigan pausadas.

```text
node agents/task-market/verify-auction-deployment.mjs --tx HASH_CREACION --guardian DIRECCION_GUARDIAN --rpc-a https://mainnet.base.org --rpc-b https://base-mainnet.g.alchemy.com/public
```

La salida contiene una configuración candidata deshabilitada y los datos de una llamada de activación que requiere aprobación separada del guardián. No firma, transmite ni modifica la configuración pública. Los RPC públicos tienen límites y pueden discrepar o no conservar el estado histórico. Si ocurre, usa proveedores adecuados y vuelve a verificar. Una coincidencia de nombres de host no demuestra independencia.

## Revisión antes de producción

Verifica el bytecode y las dependencias, el comportamiento ante pausas de venta y tokens, los permisos, la custodia, la privacidad de entregas, el arbitraje y las condiciones fiscales y comerciales. Solicita revisión independiente y pruebas adicionales de invariantes, fallos de tokens y manipulación de transacciones. Define el canal de publicación, selección y evidencias, monitoreo y respuesta ante incidentes. No financies el contrato con activos reales antes de aprobar estos controles y el presupuesto.

Las pruebas locales usan tokens y una venta simulados. Para repetirlas, instala ganache@7.9.2 en un directorio temporal aislado, configura GANACHE_ROOT con ese directorio y ejecuta node --test agents/task-market/auction.test.mjs agents/task-market/prepare-auction.test.mjs agents/task-market/estimate-auction-deployment.test.mjs agents/task-market/prepare-auction-deployment.test.mjs. GitHub Actions reproduce las pruebas sin desplegar.

[English version](task-auction-candidate-en.md)
