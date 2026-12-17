# Circle Developer Grants · propuesta de Ajolopeso

17 de diciembre de 2026 · Responsable del proyecto José Roberto de la Vega Arvizu

Estado del expediente: borrador para revisión y formulario de Circle. No constituye una candidatura enviada, adjudicación, compromiso ni ingreso. Programa y términos sujetos a la evaluación oficial de [Circle Developer Grants](https://www.circle.com/grant).

## Producto y evidencia

Ajolopeso desarrolla herramientas para que comercios y desarrolladores relacionen órdenes con pagos USDC y conserven evidencia verificable de la conciliación. La primera ruta comercial candidata es Base. El servicio publicado mantiene la recepción pausada y el router de facturas no está desplegado.

La integración Arc existente es un inspector y revisor de órdenes de solo lectura. Dos RPC consultaron un recibo público de terceros en Arc Testnet y coincidieron en el resultado. El recibo no corresponde a un pago del proyecto y no se acreditó una orden. Evidencia y reproducción en [revisión Arc](../arc-testnet-order-review.md) y [resultado](../arc-testnet-order-review-evidence-2026-12-17.json). El código actual no ofrece cobros comerciales en Arc.

Demo [Arc Lab](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/arc-usdc-lab.html) · [API candidata](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/) · [Código y revisión](https://github.com/Rocket-Harbor-420/Ajolopeso/pull/11).

El SDK incluye también revisión de candidatos de órdenes en Arc Mainnet con
dos RPC, pagador y destinatario esperados, importe exacto y finalidad. Se
verificó una transacción pública de terceros sin acreditarla al proyecto.
La integración con el libro comercial y la activación de cobros en Arc siguen
pendientes. Evidencia reproducible en `docs/arc-mainnet-order-review.md`.

### Integración demostrable de Circle

El SDK consulta directamente la API pública CCTP V2 de Circle Iris y calcula
en unidades enteras la comisión de protocolo para una cantidad de USDC.
La demostración consulta Base → Arc en mainnet sin conectar una cartera.
El vídeo presenta la salida de una consulta real fechada, renderizada como
diapositivas. No es una grabación de una transferencia ni acredita liquidación.

- Código y uso reproducible `sdk/cctp-fee-quote.js` y
  `node scripts/quote-cctp-usdc-fees.mjs base arc 10`.
- Evidencia de la consulta `circle-cctp-demo-evidence-2026-12-17.json`.
- Vídeo `circle-cctp-demo-2026-12-17.mp4`.
- Referencias [dominios CCTP](https://developers.circle.com/cctp/concepts/supported-chains-and-domains)
  y [comisiones](https://developers.circle.com/cctp/concepts/fees).

Las comisiones de gas, el relayer y otras comisiones quedan fuera del cálculo.
El módulo no quema ni acuña USDC y no sustituye la validación de atestaciones.

## Propuesta de trabajo

Solicitar USD 15,000 equivalentes en USDC para un piloto de ocho semanas en el que Arc sea la ruta de liquidación de una orden comercial separada. Los importes son estimaciones para negociar. No hay desembolsos comprometidos ni contratación realizada.

| Hito | Plazo estimado | Presupuesto | Criterio de aceptación |
|---|---|---:|---|
| Diseño e integración Arc | Semanas 1–2 | USD 3,000 | Especificación de activos, red, comisiones, finalidad y orden; adaptador Arc de testnet y documentación de instalación reproducible. |
| Checkout y conciliación | Semanas 3–4 | USD 4,500 | Flujo de orden y recibo con asociación autenticada, control atómico de duplicados y estados pendientes; pruebas de errores y dos RPC. |
| Operación y seguridad | Semanas 5–6 | USD 4,000 | Controles de pausa, alertas, recuperación, política de reintentos y revisión de riesgos. Validación de infraestructura y plan de paso a Arc Mainnet con aprobación del operador. |
| Pilotos y entrega | Semanas 7–8 | USD 3,500 | Incorporación propuesta de hasta dos comercios interesados, medición de tiempos y fallos, documentación y reporte de pagos reales solo si se producen con autorización. |

## Papel de Circle y Arc

USDC será el activo de la ruta Arc. El alcance propone integrar las herramientas de Circle que se seleccionen con el equipo técnico durante el primer hito, verificando requisitos, disponibilidad y coste antes de activarlas. La arquitectura conservará Base como ruta comercial independiente. Arc deberá ejecutar la liquidación del piloto y su conciliación, con trazabilidad de orden a recibo. No se promete uso de Circle Wallets ni custodia gestionada hasta definir los requisitos y permisos correspondientes.

El modelo previsto combina servicios de integración, soporte y herramientas para comercios. El éxito del piloto se medirá por órdenes conciliadas, tiempo de incorporación, discrepancias y pagos externos atribuibles. La meta de pilotos depende de la aceptación de comercios y no representa clientes contratados.

## Condiciones para presentar

Confirmar en el formulario oficial los requisitos de entidad, equipo, KYC, uso de materiales y términos de desembolso. Incorporar únicamente datos proporcionados o respaldados por el operador. Registrar por separado solicitud, adjudicación, restricciones y pagos liquidados. No contar fondos hasta su recepción verificable.

El 17 de diciembre el portal de Questbook mostraba abierta la cohorte 2.
El acceso de solicitante y los términos de esa cohorte siguen pendientes de
verificación. No se ha enviado una candidatura desde esta revisión.
