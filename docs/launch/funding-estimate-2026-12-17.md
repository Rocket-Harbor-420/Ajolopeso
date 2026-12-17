# Estimación de fondeo · 17 diciembre 2026 UTC

Estado F0-A y F0-B pendiente. Esta ficha es informativa y no autoriza gastos, firmas, swaps ni despliegues. El primer flujo comercial propuesto usa transferencias directas de USDC nativo en Base y conciliación por API. No necesita el router ni AJOP para recibir pagos.

## Observaciones de red

Dos RPC públicos, `https://mainnet.base.org` y `https://base-rpc.publicnode.com`, respondieron chain ID 8453 y el mismo saldo de 1,289,783,737,279,621 wei para la dirección pública registrada `0x556cA364EA9512fca9E501349630EfF15f16B9a9`. Las lecturas se realizaron alrededor de las 00:05 UTC. Los bloques más recientes diferían en tres alturas. Es un saldo observado, no prueba de control del Ledger, autorización de gasto ni garantía de disponibilidad futura. Los RPC públicos no equivalen a dos servicios productivos contratados.

## Coste de despliegue

| Partida | Resultado | Condición |
|---|---|---|
| Ruta comercial directa | 0 transacciones de despliegue de contrato propio | Requiere API, base de datos y operación. Cada pago USDC genera gas para el pagador. |
| Router opcional | Simulación a las 00:05:56 UTC, bloque 71377907, máximo estimado 0.000010733847747502 ETH | Venció a las 00:10:56 UTC. No es una cotización para firmar. |
| AJOP | Sin cotización final | Faltan parámetros y beneficiarios aprobados. |

La simulación del router usó la misma dirección registrada como deployer, tesorería y gestor solo como hipótesis de cálculo. No confirma esos roles ni una configuración adecuada de recuperación. El estimador incluyó 811332 unidades de gas con margen, 13200000 wei por gas, 24265347502 wei de cota de datos L1 y tarifa de operador estimada de cero. El saldo observado superaba la estimación en ese momento. No se firmó ni transmitió ninguna transacción. Antes de cualquier despliegue se requieren roles aprobados, nueva simulación, límites y control del operador.

## Escenario de alojamiento para cotizar

Como referencia de lista, Render publica un servicio web de USD 7/mes y PostgreSQL de USD 6/mes. Su ejemplo con 5 GB de almacenamiento añade USD 1.50/mes. Un proceso independiente de trabajo puede añadir otra instancia desde USD 7/mes. Estos importes son escenarios, no una oferta aprobada ni un presupuesto integral.

| Escenario | Base mensual | Excluye |
|---|---:|---|
| API y base, ejemplo de 5 GB | USD 14.50 | Worker, RPC, copias externas, tráfico adicional, alertas, dominio, impuestos y soporte |
| API, base y worker dedicado | USD 21.50 | RPC, copias externas, tráfico adicional, alertas, dominio, impuestos y soporte |

Fuentes consultadas el 17 de diciembre UTC: [precios Render](https://render.com/pricing), [ejemplo de aplicación y base](https://render.com/hosting/web-apps), [limitaciones del plan gratuito](https://render.com/docs/free). Render desaconseja sus instancias gratuitas para producción. Verificar tarifas, capacidad, retención y restauración antes de contratar. El proceso de webhooks y los backups externos deben presupuestarse según el despliegue elegido.

## Decisiones necesarias para cerrar F0

1. Elegir proveedor y cuenta propiedad del operador, región, capacidad, límite mensual y responsable de facturación.
2. Cotizar dos proveedores RPC de producción, respaldos cifrados separados, alertas y soporte. Definir retención y objetivos de recuperación.
3. Confirmar destinatarios y responsables de pausa, recuperación y atención. Aprobar términos comerciales, privacidad, comisiones y devoluciones.
4. Elegir si el router opcional forma parte del alcance. Si se elige, fijar roles recuperables y renovar la simulación. Mantener el presupuesto de AJOP separado.
5. Entregar al operador la ficha final con costes, destino, límites y vigencia. Tras el fondeo autorizado, comprobar restauración y conciliar una operación real controlada antes de abrir la recepción a clientes.

No se ha comprado infraestructura ni recibido financiación externa en esta revisión.
