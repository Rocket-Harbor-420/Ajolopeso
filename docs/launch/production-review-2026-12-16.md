# Preparación de pagos de producción · 16 diciembre 2026

Responsable del proyecto José Roberto de la Vega Arvizu. Esta rama es una candidata para revisión. No activa pagos ni autoriza gastos o firmas.

La revisión parte de `e29e5945c4680612070625587e2c3ada60c61aa5` y conserva la herramienta independiente incorporada por el PR 9. El alcance incluye conciliación Base/USDC, asociación de pagador a orden, controles de API, interfaz de comercio y empaquetado reproducible. La emisión AJOP y la apertura comercial quedan separadas.

El índice `docs/launch/production-source-candidate-2026-12-16.json` identifica 204 archivos de fuente con SHA-256 `10c43a0fcb138968d80fcd0962722de17d80ee943088323fbfbcd3132abb9a6b`. Los hashes de fuente normalizan finales CRLF a LF y el paquete de ejecución usa bytes LF. El paquete se verifica con `node scripts/stage-production-release.mjs --verify DIRECTORIO` después de generarlo con `--stage`.

Se ejecutaron 39 pruebas SDK, 59 del servidor, 7 del adaptador Cloudflare, 12 de checkout y 5 del panel. Pasó la verificación del contexto de contenedor. El paquete local de 84 archivos arrancó con migraciones, base sana y pagos pausados. Un RPC inaccesible impidió readiness. Esto no constituye auditoría independiente ni despliegue productivo.

Pendientes antes de producción: elegir infraestructura y presupuesto, verificar control y recuperación de roles, configurar respaldo y alertas reales, revisar los términos comerciales y conciliar una operación mainnet autorizada. El router opcional dispone de una herramienta de borrador sin firma y sin transmisión. Su uso requiere direcciones decididas por el operador y una cotización vigente.

El checkout vuelve a consultar la orden antes de solicitar el envio a la cartera. Rechaza cambios de importe, destinatario, red, activo, vencimiento, estado o pausa. La confirmacion en cadena sigue validando el tiempo del bloque.
