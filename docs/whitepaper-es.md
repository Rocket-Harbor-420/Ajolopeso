# Ajolopeso: pagos digitales que se pueden comprobar

**Actualizado: 13 de diciembre de 2026**  
**Autor: José Roberto de la Vega Arvizu**  
**Estado:** documento de producto. No es una oferta de inversión ni de venta de AJOP.

## Resumen

Ajolopeso desarrolla herramientas para que un comercio pueda comprobar si un pago digital corresponde a un pedido. La persona paga desde su propia cartera digital; el comercio conserva los datos del pedido y consulta el registro público de la red para verificar el importe, la moneda y la dirección receptora.

La meta es que este recorrido resulte claro para ambas partes y pueda integrarse en una tienda o aplicación. La demostración pública todavía usa una red de pruebas; no procesa dinero real.

## Cómo funciona el flujo de pago

1. El comercio define el pedido: importe, moneda digital, dirección receptora y red.
2. La persona revisa esos datos y autoriza el pago desde su cartera.
3. La red registra la transferencia y genera un recibo público.
4. Ajolopeso compara el recibo con el pedido. Solo cuando coinciden la red, el activo, la dirección, el importe y el estado de confirmación, el pago puede marcarse como conciliado.

Recibir un código o una firma no confirma por sí mismo que el pago llegó. El comercio conserva la decisión final sobre el estado del pedido.

## Estado actual del producto

Al 13 de diciembre de 2026:

- La demo pública crea pedidos de prueba y consulta recibos en Arbitrum Sepolia, una red de pruebas donde los activos no tienen valor económico.
- El API de pedidos está limitado a esa demo. No hay un checkout comercial de Ajolopeso para pagos reales.
- El SDK y la cartera web son piezas experimentales y no están conectados al flujo de producción.
- AJOP no está desplegado, no hay venta abierta, pagos en AJOP, reserva financiada, redención ni ingresos comerciales confirmados para Ajolopeso.
- El ensayo de 0.001 ETH en Arbitrum Sepolia fue una prueba del operador; no fue una venta ni un pago de cliente.

La presencia de código o prototipos en este repositorio no significa que esos componentes estén operando juntos en producción.

## Palabras técnicas, en sencillo

- **EVM:** redes públicas que pueden ejecutar programas compatibles con Ethereum.
- **Cartera digital:** la aplicación que una persona utiliza para ver y autorizar movimientos de sus activos.
- **Contrato inteligente:** reglas digitales que una red pública ejecuta y registra.
- **Conciliar un pago:** comprobar que el movimiento registrado coincide con el pedido.
- **Explorador de bloques:** una página para consultar contratos y movimientos públicos de una red.
- **Red de pruebas:** entorno de ensayo que utiliza activos sin valor económico.

## AJOP: propuesta económica y situación

El operador ha expresado una preferencia por **MXN $1 por AJOP como referencia para una posible oferta inicial**. Esa cifra todavía no es una oferta ni el precio de mercado del token. No representa una promesa de paridad, respaldo, cambio por pesos, recompra, rendimiento o liquidez.

Base y Polygon son las redes prioritarias propuestas, y USDC es el activo de pago preferido. La red del primer despliegue, las direcciones de los activos, el suministro total y la distribución todavía deben fijarse. El operador ha confirmado como concepto que 30% del suministro se reservaría para liberarse por hitos; faltan reglas públicas para medir esos hitos y determinar la custodia. Las otras asignaciones y la cantidad que eventualmente podría venderse no están conciliadas con una tabla final.

No está aprobada una reserva, redención, recompra, staking, minería ni un sistema de rendimiento para AJOP. Un diseño anterior con USDT0, AXO, reserva y redención quedó como propuesta histórica, no como término de venta ni derecho de compradores.

El contrato candidato del repositorio permite configurar un suministro y algunas asignaciones, pero todavía no implementa la distribución completa por hitos, una venta pública, recompensas ni la provisión de liquidez. No es el contrato de producción de AJOP.

## Descentralización y revisión comunitaria

Ajolopeso publicará las direcciones del contrato y las transacciones en la red elegida para que cualquier persona pueda consultarlas. No se exige una auditoría externa como requisito de despliegue. La revisión abierta puede empezar después de que el contrato se publique y continuar durante su operación; no equivale a una certificación ni garantiza ausencia de errores, disponibilidad o valor de mercado.

Antes de activar una función con fondos reales, Ajolopeso identificará públicamente la versión del código, la red, los parámetros, las direcciones y los permisos de administración. También preparará monitoreo, pausa, contingencia y recuperación del operador.

## Modelo de ingresos

Las vías que se están considerando incluyen diagnósticos de conciliación, integraciones y soporte para comercios, además de subvenciones, premios, patrocinios, inversión o donaciones con condiciones claras. Cada oportunidad es distinta: solo un pago externo ya liquidado cuenta como ingreso recibido. Al corte de este documento no se ha confirmado un ingreso atribuible a Ajolopeso.

## Hoja de ruta hacia producción

1. Cerrar el alcance de la primera salida: flujo de pagos, AJOP o fases separadas.
2. Definir red, activo, direcciones, límites y permisos, y conciliar la distribución del token si se incluye AJOP.
3. Calcular costos y obtener fondos externos; el presupuesto autorizado para gastos de producción registrado al 13 de diciembre es MXN $0.
4. Identificar la versión exacta del código y sus parámetros, y preparar el despliegue con monitoreo y recuperación.
5. Publicar el contrato y la guía para consultar su código y movimientos.
6. Abrir gradualmente las funciones autorizadas, observar pagos reales y conciliarlos.
7. Entregar al operador los accesos recuperables, roles, direcciones y procedimientos de contingencia.

La [hoja de ruta vigente](roadmap.md) describe el estado y los pasos con más detalle.

## Riesgos y límites

Un error en el contrato, en la dirección receptora o en los datos del pedido podría causar pérdidas, retrasos o pagos mal conciliados. Las redes, carteras, proveedores de conexión y comisiones pueden cambiar o dejar de estar disponibles. Un token puede no tener compradores o mercado líquido; el precio puede variar. Las reglas aplicables dependen de cómo se emita, venda, promocione y utilice cada activo.

La documentación describe el estado conocido del proyecto; no es asesoría legal, fiscal ni financiera. Para ver la fuente y el estado más reciente, consulta el [repositorio público de Ajolopeso](https://github.com/Rocket-Harbor-420/Ajolopeso) y el [sitio del proyecto](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/).
