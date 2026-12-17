# AJOP — ficha de decisión para el operador

Estado del 17 de diciembre de 2026. Candidata técnica en Base, sin despliegue.
José Roberto de la Vega Arvizu conserva la decisión y el control de firma.

## Bloqueo del equipo

La fecha aprobada es el 1 de enero de 2027. El código interpreta la fecha como
00:00 de Ciudad de México, equivalente a 06:00 UTC, Unix `1798783200`.
La fábrica y el contrato de vesting rechazan otra fecha. Antes de ese instante
no se pueden liberar tokens del equipo. La vesting lineal de tres años desde
el lanzamiento se conserva. En la fecha de desbloqueo se puede liberar la
parte acumulada desde el lanzamiento. Si se lanza después de la fecha, la
acumulación comienza al lanzar. Este comportamiento merece revisión si se
quiere liberar el 100% del equipo el 1 de enero.

## Decisión sobre la fábrica

La revisión de solo lectura recompila y contrasta el bytecode de creación,
los parámetros y la estimación mediante dos proveedores Base. No se firmó ni
se envió ninguna transacción. La dirección prevista depende del nonce y aún
no contiene la fábrica. La estimación corresponde únicamente a desplegar la
fábrica. Crear el token, la venta y el depósito de hitos requiere una segunda
transacción con una estimación y autorización propias.

El comprobante público de esta revisión está en
`ajop-factory-readonly-review-2026-12-17-0820.json`. La dirección candidata
del operador y del desplegador es
`0x556cA364EA9512fca9E501349630EfF15f16B9a9`. Se debe confirmar su control
efectivo y el rol de cada dirección. La alternativa del router comercial y la
fábrica AJOP no pueden usar el mismo nonce de creación. Elegir el orden y
renovar la estimación antes de firmar. Los importes publicados caducan a los
cinco minutos y no constituyen un presupuesto autorizado.

## Antes de crear la venta

Confirmar suministro exacto en unidades y decimales, porcentaje y dirección
del equipo, destinatarios de los tres hitos, umbrales, destino de no vendidos,
tesorería, propietario de la venta, ventana de venta, cupos y tasas por tramo.
Confirmar también las condiciones comerciales y legales, los controles de
recuperación y el límite de comisiones de ambas transacciones. No se debe
confundir la emisión con la habilitación del checkout comercial de USDC.

La aceptación de producción requiere además una operación real autorizada,
conciliación, recuperación del control por el operador y comprobación de los
materiales públicos. Las pruebas automatizadas no acreditan esos resultados.
