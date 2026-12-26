# Diagnóstico EVM y soporte comercial — borrador interno

Fecha: 2026-12-26  
Responsable del producto: José Roberto de la Vega Arvizu  
Estado: borrador operativo; no publicado ni conectado a un checkout  
Versión: 0.1

## Oferta propuesta

**Servicio:** Diagnóstico de conciliación EVM.  
**Precio indicado por el operador:** MXN $3,500 más IVA.  
**Plazo indicado:** hasta tres días hábiles después de recibir el alcance y la evidencia completos.

El alcance por transacción, las redes incluidas y el formato final del informe deben quedar fijados en la orden antes del cobro. Como límite inicial se propone revisar una transacción identificada por su hash y entregar un informe escrito con: red y activo observados, pagador y destinatario públicos, importe esperado y recibido, estado y confirmaciones, discrepancias detectadas y pasos de corrección. Esta propuesta de alcance no representa una capacidad ya vendida ni una entrega efectuada.

### Conversión y pago

El checkout de comercios disponible hoy acepta USDC nativo en Base. No acepta pagos con este flujo en otras redes, USDT o ETH. El importe exacto en USDC debe publicarse en la orden antes del pago, usando el FIX de Banxico correspondiente a la fecha de pago y la regla fiscal que el operador defina. No se debe inferir una cifra ni cobrar una orden sin mostrar el tipo de cambio, fecha, IVA aplicable y monto final.

Fórmula de referencia para preparar la orden:

- Precio del servicio antes de IVA: MXN $3,500.
- Bono AJOP indicado: valor de MXN $1,750 antes de IVA.
- Tipo de cambio: FIX Banxico del día de pago, expresado como MXN por USD.
- Conversión de cobro: (MXN $3,500 + IVA aplicable) dividido entre el FIX; el checkout debe redondear y mostrar el importe USDC exacto antes de crear la orden.
- Referencia para la cantidad del bono: (MXN $1,750 dividido entre el FIX) multiplicado por 100 AJOP por USDC, sujeto a la precisión y regla de redondeo que el operador publique antes del pago.
- El IVA del servicio se calcula y presenta por separado. No integra la base del bono, según la decisión del operador.

### Bono AJOP

El operador indicó que el bono se calcula sobre el precio antes de IVA y sale de la asignación desbloqueada del operador. Se propone entregarlo mediante transferencia separada solo después de que el pago del servicio aparezca confirmado y conciliado. El Merchant API no entrega AJOP automáticamente. El operador o el proceso autorizado debe comprobar la cantidad, destinatario, saldo y recibo de esa transferencia por separado.

El bono no debe anunciarse como incluido en una compra automática hasta que el checkout y el proceso de entrega estén implementados y probados. La instrucción comercial del operador es que el componente AJOP no tenga cancelación ni devolución; antes de publicarlo, los términos deben definir cómo opera esta regla y qué obligaciones aplicables existen. Esta regla no se extiende al servicio de diagnóstico. El operador todavía no ha definido la política de cancelación o devolución del servicio.

## Condición de apertura comercial

No activar una página de pago para esta oferta hasta que:

1. esté publicado el alcance exacto del diagnóstico;
2. se confirme el tratamiento de IVA y el cálculo del FIX;
3. la orden muestre precio, red, token, destinatario, vencimiento y total exacto;
4. el canal de soporte esté operativo y se hayan asignado responsable y cobertura;
5. exista una entrega idempotente que solo se ejecute cuando paymentState=confirmed;
6. se confirme el proceso del bono AJOP y se registre su recibo aparte;
7. el flujo completo se valide con una orden real de bajo valor y evidencia conciliada.

La API de comercios puede aceptar órdenes en producción Base/USDC, pero su respuesta readyz no acredita una venta. El checkout del Site principal, su conector de un destinatario y la venta directa de AJOP son flujos separados. No usar el estado de uno para describir otro.

## Cuestionario de incorporación y diagnóstico

Muse puede coordinar el primer contacto y el cuestionario una vez que se confirme un canal público de soporte. Solicitar únicamente información necesaria:

1. comercio y persona de contacto profesional;
2. objetivo del diagnóstico y sistemas que participan;
3. cadena, chainId, token y contrato que deben revisarse;
4. hash de la transacción y enlace a explorador;
5. destinatario esperado y pagador esperado, como direcciones públicas;
6. importe, moneda y referencia de orden esperados;
7. fecha aproximada del pago y número de confirmaciones observado;
8. qué mostró el checkout y qué resultado esperaba el comercio;
9. formato de entrega y persona que puede aceptar el informe.

No solicitar frase semilla, clave privada, PIN, credenciales de exchange, contraseña, token API ni acceso de firma. Una captura sirve como contexto, no como recibo. Confirmar cada transacción con datos de cadena y fuentes RPC independientes.

## Procedimiento de soporte

### Recepción

Registrar una referencia de caso, fecha, comercio, orden (si existe), red, activo, hash y resultado solicitado. No guardar datos de pago innecesarios ni secretos. Proteger los tokens de acceso a órdenes y claves API; no copiarlos en informes, correos o tablero público.

### Clasificación

- **Pendiente de confirmación:** esperar finalidad y comunicar que el estado sigue pendiente.
- **Discrepancia:** red, token, importe, pagador o destinatario no coinciden; no acreditar el pago.
- **Confirmado sin entrega:** preservar el recibo; reintentar la entrega de forma idempotente y registrar cada intento.
- **Orden vencida o duplicada:** no crear una segunda acreditación; revisar el estado y el hash usado.
- **Solicitud de devolución:** separar la solicitud del pago original; cualquier devolución sería una nueva transferencia con destinatario y autorización comprobados.
- **Incidente del servicio:** limitar nuevas órdenes mediante el control previsto, recopilar logs sanitizados y escalar al responsable técnico.

### Escalamiento y comunicación

Muse es el coordinador comercial propuesto. La ruta pública de soporte aún no está configurada y no hay SLA de respuesta publicado. Para incidentes técnicos, pagos no conciliados o sospecha de compromiso, el caso se escala al responsable backend y al operador. No prometer atención 24/7 ni respuesta autónoma mientras no exista personal, sistema de tickets y cobertura que lo sostengan.

Cada cierre debe registrar: referencia, evidencia examinada, decisión, hash y bloque cuando aplique, responsable, hora, entrega o siguiente acción. Los eventos de una operación interna no se cuentan como ingreso externo.

## Estado de capacidad

| Componente | Estado |
| --- | --- |
| Merchant API Base/USDC | En producción; readyz informa intake abierto; no demuestra una orden o pago real. |
| Checkout de comercios | Construido; incluye detección EIP-6963 y fallback EIP-1193 en Site separado. |
| Conciliación de recibos | Implementada en API con controles de orden, red, activo, pagador, destinatario, idempotencia y finalidad; todavía no se validó con un pago real de cliente. |
| Entrega del informe | No automatizada; el alcance y la entrega siguen siendo manuales. |
| Bono AJOP | No automatizado; la transferencia separada requiere conciliación y recibo propio. |
| Soporte de Muse | Diseño y cuestionario propuestos; no hay servicio autónomo ni SLA activo. |
| Site principal | Su conector de un destinatario sigue sin configurar y pausado. La venta directa AJOP es otro flujo. |

## Decisiones y evidencia que faltan

- Definición final y publicable de qué transacción y cuántas redes cubre el diagnóstico.
- Cálculo exacto del IVA y texto final de términos del servicio.
- Dirección y proceso para recibir soporte, responsable de cobertura y horario.
- Proceso operativo de entrega del informe y aceptación por el cliente.
- Proceso del bono desde la asignación del operador, con fórmula, redondeo y verificación de saldo.
- Primer pago externo real, conciliado en Base, y evidencia de entrega.
- Confirmación de recuperación y control operativo por el operador desde su propio dispositivo.

Hasta cerrar esas condiciones, este archivo es material interno de preparación y no autoriza a afirmar que el diagnóstico, el bono o el soporte autónomo ya se venden o entregan.
