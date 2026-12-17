# Preparación de pagos de producción · 16 diciembre 2026

Responsable del proyecto José Roberto de la Vega Arvizu. Esta rama es una candidata para revisión. No activa pagos ni autoriza gastos o firmas.

La revisión parte de `e29e5945c4680612070625587e2c3ada60c61aa5` y conserva la herramienta independiente incorporada por el PR 9. El alcance incluye conciliación Base/USDC, asociación de pagador a orden, controles de API, interfaz de comercio y empaquetado reproducible. La emisión AJOP y la apertura comercial quedan separadas.

El índice `docs/launch/production-source-candidate-2026-12-16.json` identifica 207 archivos de fuente con SHA-256 `d38c5efd93481df8a9ecfa55b7d403bca9c2a1284c38a1f0d461d219ea6a3d51`. Los hashes de fuente normalizan finales CRLF a LF y el paquete de ejecución usa bytes LF. El paquete se verifica con `node scripts/stage-production-release.mjs --verify DIRECTORIO` después de generarlo con `--stage`.

Se ejecutaron 39 pruebas SDK, 59 del servidor, 7 del adaptador Cloudflare, 12 de checkout y 5 del panel. Pasó la verificación del contexto de contenedor. El paquete local de 84 archivos arrancó con migraciones, base sana y pagos pausados. Un RPC inaccesible impidió readiness. Esto no constituye auditoría independiente ni despliegue productivo.

Pendientes antes de producción: elegir infraestructura y presupuesto, verificar control y recuperación de roles, configurar respaldo y alertas reales, revisar los términos comerciales y conciliar una operación mainnet autorizada. El router opcional dispone de una herramienta de borrador sin firma y sin transmisión. Su uso requiere direcciones decididas por el operador y una cotización vigente.

El checkout vuelve a consultar la orden antes de solicitar el envio a la cartera. Rechaza cambios de importe, destinatario, red, activo, vencimiento, estado o pausa. La confirmacion en cadena sigue validando el tiempo del bloque.

La conciliación de producción rechaza transferencias donde pagador y destinatario son la misma dirección. El alta de comercios y el servidor rechazan destinatarios nulos. La creación de órdenes rechaza también un pagador esperado igual al comercio. Se añadieron regresiones de verificación, creación y aprovisionamiento. Esto no identifica por sí solo a personas que controlen varias carteras ni acredita ingresos externos.

La API sirve ahora el panel y el checkout desde rutas de archivos permitidos del mismo origen. El paquete local de 85 archivos arrancó con PostgreSQL en memoria y pagos pausados. Se comprobaron por HTTP los 12 recursos públicos, las redirecciones y el rechazo de código privado. La ausencia de RPC mantiene readiness en 503. La comprobación estática del contexto Docker pasó, aunque no se construyó una imagen porque Docker no está disponible en el host. Falta verificar la interfaz en un navegador con el proxy HTTPS real.

La prueba `server/production-payment-flow.test.js` ejecuta el flujo HTTP con PostgreSQL en memoria y configuración de producción Base/USDC. Usa respuestas RPC, claves y transacciones sintéticas. Comprueba la firma de asociación, la espera de finalidad, la única acreditación persistida, el rechazo de reutilización en otra orden, la pausa y la exportación CSV. La suite del servidor pasó 62 pruebas. Esta evidencia no acredita un pago en Base Mainnet.

El CI de `main` en `fc7be43` falló en la comprobación del contexto porque omitía `sdk/read-only-rpc.js`. La rama candidata incluye ese archivo y habilita el workflow de contenedor para sus propios pushes. La construcción Docker y el ensayo en GitHub Actions deben comprobarse en el resultado de esa ejecución.

## Revisión de conexión PostgreSQL · 17 diciembre 2026 UTC

Se corrigió la carga de `DATABASE_URL_FILE` en el proceso de migración de Compose. La configuración compartida de PostgreSQL impide que parámetros de la URL anulen la verificación TLS en producción. Las conexiones sin TLS requieren seleccionar explícitamente el modo aislado de testnet. El preflight aplica la misma política. La prueba de recuperación en CI ejecuta ahora la migración Node con TLS verificado y un archivo de credenciales de prueba. La prueba local de empaquetado usa testnet y transporte sin TLS sobre una base en memoria, sin habilitar pagos reales. La validación de CI de estos cambios se registra en la solicitud de integración.
