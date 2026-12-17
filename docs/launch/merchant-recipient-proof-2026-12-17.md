# Verificación del receptor en la API Node

La API Node exige una dirección receptora verificada para crear órdenes de producción. La prueba demuestra control de una cuenta EOA mediante una firma EIP-191. No autoriza transferencias ni permisos de tokens. Una dirección de contrato EIP-1271 requiere una implementación adicional y no se admite mediante este procedimiento.

## Alta y recuperación

1. Aplicar `npm run server:migrate` en el entorno correspondiente. Las cuentas existentes permanecen sin verificar hasta completar la prueba.
2. Preparar un JSON con `name`, `chainId`, `tokenAddress`, `recipient` y `origins`, con los valores exactos del comercio. Ejecutar `node scripts/prepare-merchant-recipient-proof.mjs comercio.json`.
3. Revisar el mensaje completo en la cartera receptora y firmarlo como mensaje personal. La salida contiene `issuedAt` y `message`. La firma vence a los 15 minutos. No introducir claves privadas en ningún comando.
4. Guardar un JSON con `issuedAt` y `signature`. Para un alta nueva, usar `--recipient-proof-file prueba.json` junto con los argumentos habituales de `server/provision-merchant.js`. Para un comercio existente, ejecutar `node server/verify-merchant-recipient.js ID_COMERCIO prueba.json` con acceso autorizado a la base de datos.
5. Comprobar que la verificación terminó correctamente y que una orden puede crearse cuando la recepción esté habilitada. Los cambios de dirección invalidan la comparación con la dirección verificada. El hash de la prueba es único en la base de datos.

El procedimiento utiliza una firma de mensaje, nunca una transacción. El archivo de prueba no debe publicarse ni conservarse más tiempo del necesario. Para carteras de contrato, mantener la recepción pausada hasta disponer de un procedimiento EIP-1271 revisado.

## Alcance de despliegue

El Worker con D1 incluye el mismo formato de firma. Con la recepción pausada, aplicar `0015_recipient_proof.sql` o llamar al endpoint autenticado `POST /v1/operations/migrations/recipient-proof` con `{"confirm":"MIGRAR TITULARIDAD"}`. El endpoint es idempotente. Para verificar un comercio existente, enviar `issuedAt` y `signature` a `POST /v1/operations/merchants/{merchantId}/verify-recipient` con la credencial privada de operaciones. El mensaje se construye a partir de la configuración registrada del comercio. El estado de disponibilidad exige que el esquema esté preparado. Los comercios existentes permanecen sin verificar hasta completar el procedimiento.

Estas modificaciones requieren desplegar la versión correspondiente. No habilitan pagos en la versión publicada. El servicio de piloto independiente con destinatario fijado por configuración conserva su propio procedimiento de autorización.
