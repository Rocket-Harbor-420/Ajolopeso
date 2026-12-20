# Checkout · coordinación entre pestañas, versión 32

Publicado el 20 de diciembre de 2026 en el [servicio comercial](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/). Fuente `27e58f54ce34adac38ece268d22284527841ee29`, despliegue `appgdep_6b279f05dd308191837ca2852be2dcd7` con estado `succeeded`.

El flujo de pago adquiere un bloqueo exclusivo del navegador durante la interacción con la cartera. Una segunda pestaña del mismo origen y perfil no puede iniciar simultáneamente el flujo de la misma orden. Si el navegador no ofrece Web Locks, el pago se detiene con un mensaje de compatibilidad. El marcador persistente de resultado incierto y la conciliación del servidor siguen vigentes.

El bloqueo no coordina dispositivos o perfiles diferentes. Tampoco reemplaza la verificación de recibos ni el control de doble acreditación en el servidor. En un pago directo aún es posible que un usuario transfiera manualmente más de una vez. La ruta de router requiere sus controles independientes en cadena.

La copia del repositorio pasó 72 pruebas y la fuente del Site pasó 69. Chromium aislado verificó recuperación tras recarga en 1280 y 390 píxeles y exclusión mutua entre dos pestañas reales. El servidor de prueba usa una cartera simulada y no mueve fondos.

Una consulta de lectura posterior a la publicación obtuvo `/readyz` saludable en Base 8453 y esquema de piloto listo. Una ruta de checkout sintética respondió HTTP 200, `no-store` e incluyó el bloqueo. La recepción general permanece pausada. No se creó una orden real ni se realizó un pago.
