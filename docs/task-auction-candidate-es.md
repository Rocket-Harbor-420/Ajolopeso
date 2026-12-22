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
node agents/task-market/prepare-auction.mjs --rpc https://base-rpc.publicnode.com --auction DIRECCION_SUBASTA --resolver DIRECCION_ARBITRO --terms condiciones.txt --deadline 2027-01-15T18:00:00Z --work-hours 48 --usdc 10
```

También admite `--ajop IMPORTE` en lugar de `--usdc`. El operador debe revisar destinatarios, importe, red, permisos y datos antes de firmar. Si la apertura falla tras la aprobación, revoca el permiso restante. La cotización USDC vence a los diez minutos. Se necesita ETH para gas. El ejemplo no indica que exista una subasta desplegada.

## Estimación de despliegue

`node agents/task-market/estimate-auction-deployment.mjs DIRECCION_PUBLICA [RPC_HTTPS]` compila el candidato, comprueba las dependencias registradas y simula la creación en Base. Estima gas de ejecución, tarifa de datos L1 y tarifa del operador mediante lecturas RPC. No firma ni transmite.

La lectura del 22 de diciembre de 2026, bloque 73679635, estimó 1 594 611 unidades de gas y un coste total de 0.000009591034612023 ETH. La cifra varía con las tarifas y excluye las transacciones posteriores, revisión y operación. Un presupuesto propuesto de hasta 0.0000192 ETH cubriría aproximadamente el doble de esa estimación para la creación. Requiere autorización específica y una nueva cotización antes de firmar. Un saldo en una dirección no equivale a presupuesto aprobado.

El hash de creación simulado fue `0x7e215f624c0e1bebb576c7735393a3f7b7f4f2ef86dbb2f4cd10ae4f0dee25c2` y el hash de ejecución simulado fue `0x3c6e5e9bf545d03e0af7a097ff7b5471c63f15450638c14e6d2bf40c279b95be`. Ambos corresponden a los argumentos y la compilación del estimador. La dirección y el recibo reales deben verificarse después de cualquier despliegue autorizado.

## Revisión antes de producción

Verificar bytecode y dependencias, comportamiento ante pausa de venta y tokens, exactitud de permisos, custodia de fondos, privacidad de entregas, arbitraje, responsabilidad fiscal y condiciones comerciales aplicables. Solicitar revisión independiente y pruebas adicionales de invariantes, fallos de tokens y manipulación de transacciones. Definir el canal de publicación, selección y evidencias, interfaz de retiro, monitoreo y respuesta ante incidentes. El contrato carece de función administrativa de rescate y de pausa propia. No financiarlo con fondos reales antes de aprobar estos controles y el presupuesto de despliegue.

Las pruebas locales usan tokens y una venta simulados. Para repetirlas, instala `ganache@7.9.2` en un directorio temporal aislado, configura `GANACHE_ROOT` con ese directorio y ejecuta `node --test agents/task-market/auction.test.mjs agents/task-market/prepare-auction.test.mjs`. El flujo de GitHub Actions reproduce las pruebas sin desplegar.

[English version](task-auction-candidate-en.md)
