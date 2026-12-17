# Escenarios de venta de AJOP con moneda estable

Herramienta de planificación, versión 1, 17 de diciembre de 2026. Dirección del proyecto y crédito José Roberto de la Vega Arvizu. Estado de revisión interno. No autoriza emisión, venta, publicidad ni inversión.

## Uso

Desde la raíz del repositorio

```sh
node --test tools/finance/estimate-ajop-fixed-stablecoin.test.mjs
node tools/finance/estimate-ajop-fixed-stablecoin.mjs --supply=42000000000000 --tokens-per-stable=100 --operator-bps=500 --payment=10
```

El parámetro opcional `--property-value-usd` registra una valoración inmobiliaria declarada como dato separado. Su uso para calcular un precio hipotético no crea derechos sobre el inmueble.

## Lectura del escenario

Con 42 billones de AJOP, 100 AJOP por unidad estable y 500 puntos básicos para el operador, el inventario de venta es de 39,9 billones de AJOP. Un pago de 10 unidades entregaría 1.000 AJOP. La valoración totalmente diluida al precio fijo sería de 420.000 millones de USD nominales y la venta completa del inventario sumaría 399.000 millones de unidades estables brutas.

Estos valores son cálculos aritméticos. La oferta máxima, el precio de referencia de mercado, la demanda y el dinero recibido requieren evidencia propia. Se supone paridad de la moneda estable con el dólar. Las cifras excluyen comisiones, impuestos, restricciones, costes de operación y posibles pérdidas de paridad. No se presume liquidez ni posibilidad de reventa. El valor de un inmueble fuera de la cadena no equivale a una reserva custodiada en el contrato.

La herramienta calcula con enteros y representa resultados decimales redondeados. No conecta carteras ni transmite transacciones. Los parámetros definitivos del contrato y las condiciones de venta se deciden por separado.
