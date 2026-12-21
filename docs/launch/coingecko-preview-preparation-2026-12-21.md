# Ajolopeso · preparación de vista previa en CoinGecko

Responsable institucional José Roberto de la Vega Arvizu. Revisión del 21 de diciembre de 2026. Estado **preparado, sin enviar**. No existe aprobación de CoinGecko ni mercado verificado.

## Ruta y evidencias

- [Guía oficial de vista previa](https://support.coingecko.com/articles/8781880141-how-to-preview-list-tokens-on-coingecko) y [formulario oficial](https://partner.coingecko.com/request-form/new). La guía solicita elegir Preview Listing, anuncio oficial de fecha y hora, prueba pública del equipo, datos de intercambio y notas adicionales. Permite indicar que la fecha está por confirmar y usar un marcador de intercambio cuando aún no hay uno confirmado.
- [Página oficial de lanzamiento](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ajop-launch.html) anuncia 1 de enero de 2027 a las 00:00 de Ciudad de México. La activación de emisión y apertura requiere operaciones separadas.
- [Publicación del creador](https://x.com/GodHarborx/status/2134822858794643480) solicita expresamente la vista previa y distingue la fecha anunciada de la activación. Es una prueba preliminar. Si CoinGecko exige una publicación posterior con ID de solicitud y enlace de GeckoTerminal, se necesita el ID real y un mercado verificable.
- [Coordinador en Base](https://basescan.org/address/0x163665C04D4355dB1424D480e19417a0Ac97f2AB) y [transacción de creación](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf). Dos proveedores concordaron en el bloque finalizado 73108962. El token aún no estaba creado. El desplegador auxiliar `0x732F7ad0840B6D3c0c8E7cd7A449ff46e4Bdc8Dc` tenía nonce 1. La dirección CREATE calculada `0x3a6900d71fc460010F52c9ea967257f79d49e21f` es una predicción condicionada a que no cambie ese nonce. No es un contrato desplegado. Revalidar antes de utilizarla y sustituirla por el evento real de creación cuando exista.
- Máximo aprobado 42 billones AJOP, emisión y circulación observadas cero. Distribución prevista 5 % operador, 5 % bóveda de equipo, 90 % mediante compras. No se confirmó intercambio, pool, precio ni capitalización de mercado. La cifra de USD 240 000 es un dato comunicado por el equipo sin corroboración de mercado.

## Acuse de soporte

Outlook recibió la confirmación automática del ticket **33404** de CoinGecko el 21 de diciembre. El mensaje indica que las solicitudes de listado deben enviarse mediante el formulario específico. No resuelve la pregunta sobre contrato y TGE. Próxima revisión el 28 de diciembre, sin duplicar la consulta. La [lectura posterior de Base](ajop-listing-chain-snapshot-20261221-followup.json) confirma el estado del coordinador en el bloque finalizado 73133964.

## Materiales y pasos pendientes

El [logo PNG](../brand/ajolopeso-cmc-200.png) mide 200 × 200 y el [banner PNG](../brand/ajolopeso-listing-banner.png) mide 1440 × 480. El banner se reproduce con `node docs/brand/render-listing-banner.mjs`.

El formulario requiere sesión, archivos de imagen, declaraciones y hCaptcha. El último paso observado mostraba «Login to Submit». No se aceptaron condiciones ni se envió una solicitud. Confirmar que la interfaz está en Preview Listing antes de finalizar. Elegir Regular Pass gratuito. Si el formulario exige datos incompatibles con el estado verificable, solicitar aclaración a soporte en lugar de declarar un listado o contrato inexistente. Guardar el acuse e ID reales y actualizar el CRM después del envío. No se contrató Fast Pass.
