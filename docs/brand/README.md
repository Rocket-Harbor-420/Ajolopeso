# Ajolopeso · identidad gráfica para CoinMarketCap

El archivo [PNG de 200 × 200](ajolopeso-cmc-200.png) es una versión del icono de marca publicado en https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/brand/ajolopeso-icon.svg . El SVG fuente se conserva aquí para reproducir el resultado. Las esquinas son transparentes.

Desde la raíz del repositorio, después de instalar las dependencias fijadas, ejecutar `node docs/brand/render-cmc-logo.mjs` para regenerar el PNG y `node --test docs/brand/render-cmc-logo.test.mjs` para comprobarlo.

## Estado de la solicitud

La ruta oficial es https://coinmarketcap.com/request/ y la modalidad de listado nuevo admite `NA` como dirección de contrato para una ficha sin seguimiento cuando el token aún no existe. El coordinador de Base no es el contrato del token. No utilizar su dirección como dirección de AJOP.

El equipo comunica USD 240,000 como estimación declarada. Sin token emitido, precio de mercado y oferta circulante sustentados, no hay capitalización de mercado comprobada. La cifra se puede comunicar en la descripción o las pruebas como declaración del equipo, sin usarla para calcular un precio o una oferta circulante. El portal de autorreporte se destina a activos existentes. La aceptación y categoría del listado dependen de CMC.

La información técnica se obtiene del expediente [de evidencia](../launch/ajop-listing-chain-evidence.md). El operador debe revisar y aceptar los términos del formulario antes de enviarlo.
