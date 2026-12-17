# Ajolopeso — recepción multirred y propuesta de emisión

Fecha 17 de diciembre de 2026  
Responsable técnico José Roberto de la Vega Arvizu / equipo técnico  
Estado propuesta de diseño, pendiente de decisiones económicas y revisión especializada. No habilita ventas ni despliegues.

## Valoración declarada

El operador comunica USD 210,000 vinculados con oficinas en San José Iturbide, Guanajuato, México. Registrar como valoración externa declarada. Para describirla como respaldo de AJOP hacen falta titularidad, avalúo independiente y vigente, gravámenes, derechos jurídicos del tenedor, entidad obligada y un mecanismo ejecutable de realización. Una dirección o hash on-chain no acredita por sí solo el valor ni la propiedad de un inmueble.

La FDV del token es el precio de referencia multiplicado por el suministro totalmente diluido. No equivale al valor del inmueble, al capital recibido ni a una reserva. Si el suministro es 42,000,000,000 AJOP, USD 210,000 de FDV implican USD 0.000005 por AJOP. Si se usa el sentido español de 42 billones, 42,000,000,000,000, el precio sería USD 0.000000005. Confirmar la cifra exacta en unidades antes de configurar. Son cálculos aritméticos de referencia, sin garantía de negociación o liquidez.

## Recepción en distintas redes

Un contrato en Base solo observa su propia cadena. Para aceptar pagos desde otras redes hace falta una ruta verificable por red, un servicio de mensajería o puente compatible, y un contrato receptor en Base. Una transferencia directa a una dirección de Base desde otra red no aparece automáticamente en Base. Los usuarios deben ver red, activo, importe, destino, coste y tiempo antes de firmar.

Circle CCTP permite mover USDC entre redes admitidas mediante quema en origen y emisión en destino por el protocolo de Circle. Base, Ethereum, Arbitrum y Polygon PoS figuran en la lista consultada. BNB Smart Chain figura para USYC solamente y no debe anunciarse como ruta CCTP para USDC. Verificar de nuevo la lista, contratos oficiales y disponibilidad antes de cada activación. Cosmos/ATOM requiere una integración separada. CCTP no cubre cualquier stablecoin ni sustituye la lógica de AJOP. La quema se efectúa por el mecanismo del emisor, no por una función arbitraria del contrato Ajolopeso.

Fuentes  
- [Circle CCTP](https://developers.circle.com/cctp)  
- [Redes, dominios y activos admitidos](https://developers.circle.com/cctp/concepts/supported-chains-and-domains)

## Diseño propuesto por etapas

1. Mantener pagos comerciales separados de emisión AJOP. Base/USDC nativo como primera ruta, con conciliación y soporte verificables. Una transferencia USDC a tesorería deja esos fondos disponibles para su titular. No destruye USDC.
2. Diseñar una orden única con red y activo de origen permitidos, importe, receptor en Base, destinatario AJOP, cotización, vencimiento y límites. Verificar la procedencia y el estado final mediante el protocolo elegido. No aceptar como prueba una captura o un hash aportado sin verificar.
3. Para cada ruta CCTP comprobar mensaje autenticado, dominio y token origen/destino, destinatario, importe neto y nonce. Consumir la orden y el mensaje una sola vez. La emisión o entrega de AJOP solo ocurre después de verificar el abono exigido. Si la entrega falla, mantener un estado recuperable y evitar dobles emisiones. Definir cancelación, pagos tardíos y reembolsos antes de abrir.
4. Usar una única autoridad de emisión y un límite global. Si se representa AJOP en otras cadenas, definir conservación del suministro, verificación y reconciliación entre cadenas. Limitar exposición por ruta, pausar por incidente, registrar eventos y probar recuperación.
5. Medir gas en origen y destino, tasas del proveedor, tiempos y fallos. El despliegue y las transacciones requieren gas o un patrocinador explícito. Sin presupuesto o subsidio comprobado no existe despliegue gratuito garantizado.

## Custodia y contabilidad

Hay tres diseños distintos. Pago comercial a tesorería, depósito segregado en reserva y quema efectiva son movimientos diferentes. Si los USDC quedan en una tesorería con clave, pueden salir de ella. Si se bloquean en un contrato sin salida, no financian operación y pueden quedar inmovilizados para siempre. Si se queman mediante el emisor, tampoco quedan como activos recuperables del proyecto. La capitalización de mercado no se bloquea mediante un contrato. Tampoco queda garantizado el precio de AJOP.

Si se pretende respaldar una redención, definir activos segregados, cobertura, fuente de precios, quién puede disponer de fondos, derechos y procedimiento de salida. Evitar llamar respaldo a la FDV. Separar ingresos disponibles, reserva restringida y gastos.

## Decisiones antes de construir la venta

- Suministro exacto en unidades y distribución aprobada. Conciliar 50/30/10/5/5 con beneficiarios, hitos y fecha de bloqueo del equipo del 1 de enero de 2027.
- Precio de venta y moneda de referencia. Las tasas históricas de 300 y 60 AJOP por USD y MXN 1 por AJOP requieren una decisión única. Establecer fuente USD/MXN, vigencia y redondeo si corresponde.
- Destino de los pagos y porcentaje disponible para operación frente al que queda inmovilizado. Definir si existen derechos de redención y a quién corresponden.
- Redes y contratos oficiales permitidos, comisiones máximas, tolerancia de precio, confirmaciones, contingencias y soporte.
- Beneficiarios y control de tesorerías, roles de pausa, custodia, revisión jurídica de oferta y obligaciones fiscales en la jurisdicción aplicable.
- Presupuesto de despliegue, verificación y operación. Estimar gas con parámetros y precio actuales antes de solicitar firma.

## Criterios de aceptación

Pruebas de mensajes duplicados, red equivocada, cotización vencida, importes netos insuficientes, reorganización, indisponibilidad de proveedor, límites de suministro y recuperación tras fallo. Revisión independiente de contratos y rutas antes de recepción pública. Verificar despliegue, roles, operaciones de prueba controladas y conciliación de un pago comercial real autorizado. No registrar cotizaciones, FDV ni fondos propios reciclados como ingresos externos.