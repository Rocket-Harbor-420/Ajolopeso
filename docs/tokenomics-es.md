# AJOP: propuesta económica y estado actual

**Actualizado: 13 de diciembre de 2026**  
**Estado:** propuesta de trabajo; no es una oferta de venta. AJOP todavía no está desplegado. No hay venta abierta ni pagos en AJOP.

## En pocas palabras

AJOP es un token propuesto para el ecosistema Ajolopeso. Su distribución, el contrato que lo emita y cualquier venta deben quedar descritos en el código y en los datos públicos de la red elegida. Publicar el código y las transacciones permitirá que cualquier persona los consulte y haga su propia revisión comunitaria. Ajolopeso no exige una auditoría externa como condición previa de despliegue. La revisión abierta tampoco es una certificación ni garantiza que el código o el token estén libres de fallas.

El token todavía no existe en una red de producción. Los contratos de ejemplo y las pruebas locales no crean AJOP utilizable ni habilitan pagos reales.

## Preferencias registradas; decisiones todavía pendientes

- Se prefiere usar **MXN $1 por AJOP como precio de referencia de una posible oferta inicial**. No es una cotización activa ni una promesa de que el token conservará ese precio, podrá cambiarse por pesos o tendrá compradores.
- **Base y Polygon** son las redes prioritarias propuestas; **USDC** es el activo de pago preferido. La red, las direcciones correctas de los activos y el orden de lanzamiento todavía deben confirmarse.
- El operador confirmó como concepto que **30% del suministro se reservaría para liberarse por hitos**. Aún faltan las reglas completas: cómo se mide cada hito, quién custodia los tokens, qué pasa si no se alcanza una meta y cómo el público verifica la liberación.
- Las demás asignaciones, el suministro total y la cantidad que eventualmente podría ofrecerse no están conciliados con una tabla maestra aprobada. Por eso aquí no se publica un reparto total ni una cantidad de venta.
- No hay reserva que respalde un precio, derecho de redención, recompra, rendimiento, staking ni minería aprobados. Una cantidad de tokens asignada a liquidez tampoco constituye dinero disponible por sí sola.

## Cómo entender el precio de referencia

Una oferta podría mostrar el precio en pesos y, si se habilita el pago con cripto, calcular el importe equivalente en USDC según una cotización con fuente y hora de vencimiento visibles. Ese cálculo solo serviría para esa oferta concreta. No garantiza que AJOP valga MXN $1 en un mercado, que exista liquidez suficiente para venderlo o que el proyecto lo recompre.

El valor de mercado depende de compradores y vendedores, de la utilidad real del producto, de la liquidez, de la distribución de los tokens y de las condiciones del mercado. Una cifra de precio o una valoración teórica no es financiación recibida por el proyecto.

## Contrato, distribución y control

El contrato candidato disponible en el repositorio permite configurar un suministro y algunas asignaciones, pero no implementa por sí solo la distribución por hitos del 30%, una venta pública, staking, recompensas o provisión de liquidez. No representa todavía una tabla económica aprobada y no debe presentarse como el AJOP de producción.

Antes de activar una venta habrá que publicar y hacer legibles, al menos:

1. El suministro total y el destino de cada parte.
2. Qué parte se ofrece, bajo qué precio y condiciones, y cómo se entregan o reembolsan los pagos.
3. Las redes y direcciones exactas de AJOP y de cada activo aceptado.
4. Quién puede administrar o pausar cada función y cómo se recupera el control.
5. Los hitos y reglas para liberar tokens, incluidos responsables y evidencia verificable.

En lenguaje sencillo: el contrato define cuántos tokens existen, quién puede distribuirlos y qué reglas ejecuta automáticamente. Esas reglas deben poder comprobarse en el código y en la red.

## Estado de la primera salida a producción

Al 13 de diciembre de 2026:

- AJOP no está desplegado en producción y no hay venta pública abierta.
- No hay financiación de lanzamiento confirmada en las cuentas del proyecto ni un presupuesto aprobado para gastos pagados.
- La demostración de pagos disponible usa Arbitrum Sepolia, una red de pruebas con activos sin valor económico. No es una tienda de producción.
- Base y Polygon son preferencias registradas, pero la red concreta de la primera implementación y sus direcciones de pago están pendientes.
- El código y las transacciones serán consultables públicamente cuando se despliegue el contrato. La revisión comunitaria puede realizarse después del despliegue y continuar durante la operación.

La primera salida debe mostrar el estado real de cada componente y no anunciar como disponible una función que todavía no esté desplegada o financiada.

## Propuestas antiguas que ya no representan el diseño actual

Versiones anteriores exploraron una reserva de USDT0 en Arbitrum, redenciones a un valor ligado al peso, un paquete de AJOP y AXO, pagos al operador desde ese paquete, staking y un DEX. Esos planteamientos no fueron aprobados ni desplegados; no describen derechos vigentes ni condiciones de compra. No deben usarse como oferta, configuración de contrato o promesa de respaldo.

## Riesgos que conviene explicar con claridad

- El precio puede subir o bajar; podría no haber compradores ni liquidez para vender.
- Un error en el contrato, en una dirección o en una configuración puede causar pérdidas o bloquear tokens.
- Las redes públicas, las carteras, los proveedores de datos y las comisiones pueden fallar o cambiar.
- Los controles administrativos y la distribución pueden concentrar poder si no se publican y limitan claramente.
- Las reglas aplicables dependen de cómo se emita, distribuya, promocione y utilice el token. El proyecto debe describir su operación y atender las obligaciones que correspondan.

## Fuentes para seguir el estado

- [Repositorio público y código](https://github.com/Rocket-Harbor-420/Ajolopeso)
- [Hoja de ruta](roadmap.md)
- [Arquitectura del producto](architecture.md)
- [Sitio público y estado de la demo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/)

Este documento describe preferencias y propuestas; no es una oferta, promesa de rendimiento ni garantía de precio o redención.
