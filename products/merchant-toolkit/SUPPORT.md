# Guía rápida para pagos EVM / Quick guide for EVM payments

**Estado / Status:** la API de Base/USDC está publicada en [Ajolopeso Merchant](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/). La recepción general permanece pausada. Utiliza únicamente una orden autorizada del comercio y comprueba su red y activo antes de pagar. Las demos de testnet usan activos sin valor comercial.

The Base/USDC API is published at [Ajolopeso Merchant](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/). General intake remains paused. Use only a merchant-authorized order and check its network and asset before paying. Testnet demos use assets with no commercial value.

## Español

### Antes de pagar

1. Comprueba que la orden muestre comercio, producto, importe exacto, red y token admitidos, destinatario y vencimiento.
2. Confirma en la cartera la misma red y activo que muestra la orden. Revisa destinatario e importe en la pantalla de confirmación.
3. La transferencia directa no requiere `approve` ni aprobación ilimitada. No compartas frase de recuperación, clave privada, PIN ni códigos.

### Estados y problemas habituales

- **Pendiente / esperando hash:** no hay una transacción verificable. Revisa la cartera antes de intentar pagar otra vez.
- **En revisión:** se aportó un hash, pero faltan datos o confirmaciones. Conserva el mismo hash y vuelve a consultar; no pagues de nuevo mientras se revisa.
- **Confirmado:** el servidor verificó red, token, destinatario, importe, recibo y confirmaciones. Guarda el ID de orden y enlace al explorador.
- **Vencido o incorrecto:** no significa que una transferencia pueda revertirse. No envíes otra hasta conciliar el hash con el comercio.

Si el pago está pendiente, usa red/token equivocados, el importe no coincide o aparece duplicado:

1. No envíes un segundo pago para “desbloquear” el primero.
2. Contacta al comercio que emitió la orden.
3. Comparte por un canal privado solo ID de orden, red/`chainId`, activo, hora aproximada y hash público. No publiques datos de la orden.
4. Comprueba el hash en el explorador oficial. Una captura no prueba por sí sola la liquidación.

### Devoluciones y privacidad

- Una devolución es una transferencia nueva del comercio a la cartera pagadora; no borra ni revierte la transferencia confirmada.
- El comercio decide conforme a sus términos y necesita fondos disponibles en la cartera remitente.
- Antes de firmar, revisa red, token, destinatario e importe. Ajolopeso no firma ni envía fondos por el comercio.
- Nunca envíes semillas, claves, contraseñas, códigos de autenticación ni acceso remoto.

El correo `harboristhelaw@outlook.com` figura en el sitio público como contacto de consultas generales. No se ha confirmado como mesa de soporte de pagos monitorizada y no tiene horario ni tiempo de respuesta comprometidos. Para una compra, contacta primero al comercio.

## English

### Before paying

1. Check that the order shows the merchant, item, exact amount, supported network and token, recipient, and expiration.
2. Make sure your wallet uses the same network and asset. Verify the recipient and amount on the wallet confirmation screen.
3. Direct transfers do not require `approve` or an unlimited allowance. Never share your recovery phrase, private key, PIN, or codes.

### Common statuses and issues

- **Pending / awaiting hash:** there is no verifiable transaction yet. Check your wallet before trying again.
- **Under review:** a hash was submitted, but some details or confirmations are missing. Keep the same hash and check again; do not pay twice while it is being reviewed.
- **Confirmed:** the server verified network, token, recipient, amount, receipt, and confirmations. Keep the order ID and explorer link.
- **Expired or mismatched:** this does not mean a transfer can be reversed. Do not send another transaction until the merchant reconciles the existing hash.

If a payment is pending, uses the wrong network/token, has the wrong amount, or appears duplicated:

1. Do not send a second payment to “unlock” the first.
2. Contact the merchant that issued the order.
3. Privately share only the order ID, network/`chainId`, asset, approximate time, and public transaction hash. Do not post order details publicly.
4. Check the hash on the network's official explorer. A screenshot alone does not prove settlement.

### Refunds and privacy

- A refund is a new transfer from the merchant to the payer's wallet; it does not erase or reverse the confirmed transfer.
- The merchant decides under its terms and needs funds in the sending wallet.
- Before signing, verify the network, token, recipient, and amount. Ajolopeso does not sign or send funds for the merchant.
- Never send recovery phrases, keys, passwords, authentication codes, or remote access.

`harboristhelaw@outlook.com` appears on the public site as a general inquiry contact. It has not been confirmed as a monitored payment-support desk; no coverage hours or response time are promised. For a purchase, contact the merchant first.
