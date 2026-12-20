# Checkout · recuperación ante recarga y resultado incierto

Responsable técnico del proyecto José Roberto de la Vega Arvizu. Revisión del 20 de diciembre de 2026.

## Cambio publicado

La versión 31 del servicio Base/USDC conserva el código de acceso de la orden en la sesión de la pestaña cuando el navegador permite ese almacenamiento. El código se elimina del fragmento de la URL después de guardarlo. Si el almacenamiento de sesión falla, se conserva el fragmento para que el enlace pueda recuperarse.

Antes de solicitar el envío a la cartera, el checkout guarda un marcador local de solicitud. Si la cartera devuelve un hash, lo conserva y lo presenta al recargar. Un rechazo explícito de la cartera, código 4001, permite volver a intentar. Cualquier otro resultado incierto conserva el marcador y pide revisar la actividad de la cartera antes de continuar. El marcador compartido no contiene el código de acceso. Si no se puede guardar el estado de pago, el checkout no inicia el envío.

El almacenamiento del navegador ayuda a evitar reenvíos accidentales y sincroniza cambios entre pestañas del mismo origen. No sustituye la conciliación del servidor ni garantiza exclusión simultánea entre dispositivos o navegadores. Si se borran los datos del navegador, se requiere consultar la cartera y al comercio antes de emitir otra orden. Las verificaciones del servidor mantienen la prevención persistente de doble crédito.

## Evidencia

- Site `appgprj_6b21d7c4abe081919158fbbe20d6b180`, versión 31, commit `735a99c83211810d2632582a5be3f060252060d0`.
- Despliegue `appgdep_6b279a9523608191bc9d23d3cda75f08`, estado comunicado por Sites `succeeded`.
- [Checkout publicado](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/pay/00000000-0000-4000-8000-000000000000) respondió 200, incluyó el código de recuperación y el control de envío, y devolvió `Cache-Control: no-store`. El identificador de ruta se usó solo para comprobar la página, sin crear una orden.
- `/readyz` respondió saludable, cadena 8453, dos RPC saludables, esquema de piloto listo y recepción general pausada.
- 68 pruebas en la copia de Sites y 71 en el repositorio pasaron. Las nuevas pruebas cubren recarga después de recibir un hash, resultado incierto, rechazo explícito y fallos de almacenamiento.
- `scripts/smoke-checkout-browser.mjs` ejecutó Chrome aislado a 1280 y 390 píxeles con API y cartera simuladas. En ambos casos se recargó la página y se comprobó que el botón de pago permaneció deshabilitado tras un envío o resultado incierto. Este ensayo no ejercita una cartera real.

No se emitió una transacción ni se acreditó un pago real durante esta verificación. Quedan pendientes el piloto con una cartera autorizada, la conciliación en cadena y la recuperación independiente del operador.
