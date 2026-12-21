# Estados de pago publicados en checkout · 21 de diciembre de 2026

## Resultado

La versión 35 del candidato de producción de la API de comercios incorpora el estado de pago y devolución en el checkout público. El estado se obtiene de los registros del servidor y una devolución solo se marca como verificada cuando se concilia su transferencia. La interfaz permite actualizar el estado y abrir el enlace del explorador cuando existe una devolución verificada.

## Evidencia

- Código integrado en [PR 157](https://github.com/Rocket-Harbor-420/Ajolopeso/pull/157), commit de integración `f8e62335cbc8ef4e4f0614cab5ba78ea22255a59`.
- Site versión 35, commit `d7539e36cc6119ae356860073089924d278413b0`, despliegue `appgdep_6b2892ed38fc819187167ed90977fa48` con estado succeeded.
- [API publicada](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/readyz) respondió HTTP 200. D1 y el esquema están disponibles, dos comprobaciones RPC resultaron saludables, `paymentsPaused=true` y `paymentIntakeOpen=false`.
- La ruta pública de checkout respondió HTTP 200 y entregó los controles de estado, actualización y enlace de devolución. Se usó un identificador de ejemplo para comprobar el contenido estático.
- Las 73 pruebas locales de la copia del Site pasaron y el Worker compiló. La revisión integrada incluye pruebas del SDK y verificaciones de entrega.

## Límites

La consulta pública no demuestra que se haya procesado un pago o una devolución real. No se firmaron ni enviaron transacciones en esta publicación. Sigue pendiente el piloto autorizado en Base, su conciliación y la comprobación independiente de recuperación antes de abrir la recepción general.

