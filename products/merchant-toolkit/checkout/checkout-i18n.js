const messages = {
  es: {
    "router.fee.approve": "Autorización",
    "router.fee.pay": "Pago",
    "router.fee.unavailable": "No se pudo estimar el coste de esta operación. No se solicitó la firma de esta operación. Si ya autorizaste USDC, revisa la autorización en tu cartera antes de reintentar.",
    "router.reset": "La autorización existente tiene otro importe. Revisa y revócala en tu cartera antes de continuar.",
    "router.approve": "Revisa la autorización exacta de USDC para el router. Después se solicitará el pago por separado.",
    "router.approval.pending": "La autorización no se confirmó. Revisa su estado en tu cartera antes de continuar.",
    "router.pay": "Confirma el pago de la factura al comercio en tu cartera.",
    "authorization.notice": "En producción, después de transferir se solicita una firma de mensaje para asociar el pago a esta orden. No autoriza movimientos de fondos.",
    "wallet.eoa.required": "Este flujo requiere una cuenta EVM de firma personal compatible. No envíes fondos desde una cuenta de contrato.",
    "authorization.request": "Firma el mensaje de conciliación de esta orden. No autoriza otra transferencia. Si cancelas, conserva el hash y vuelve a verificarlo.",
    "authorization.resume": "Para continuar la conciliación, verifica el hash y firma el mensaje con la misma cuenta que pagó. No vuelvas a pagar.",
    "authorization.expired": "La orden venció. Si ya pagaste antes del vencimiento, verifica el hash con la misma cartera. No envíes otra transferencia.",
    "brand.subtitle": "Pago de comercio", "eyebrow": "PAGO CON CRIPTOMONEDA", "title": "Paga con USDC", "testnet.title": "Prueba con {symbol} sin valor", "qr.title": "Enlace de pago Ajolopeso",
    "intro": "Revisa la red, el importe y el destinatario antes de confirmar.", "qr.alt": "Código QR del enlace de pago; contiene un acceso limitado a esta orden",
    "qr.heading": "Abre el pago en otro dispositivo", "qr.copy": "Escanea este código con la cámara y continúa en un navegador con tu cartera. El enlace da acceso solo a esta orden.",
    "copy.link": "Copiar enlace de pago", "field.amount": "Importe", "field.network": "Red", "field.fee": "Gas estimado", "field.recipient": "Destinatario", "copy": "Copiar", "field.expires": "Vence",
    "pay": "Conectar cartera y pagar", "wallet.safety": "La estimación incluye los componentes de red que el checkout puede consultar; en Base, el costo de publicación L1 es un límite estimado y puede cambiar. La comisión exacta aparece en tu cartera: confirma el coste final y los datos de la transferencia antes de firmar. Ajolopeso nunca te pedirá tu frase de recuperación.",
    "manual.summary": "Ya envié el pago o quiero revisar una transacción", "tx.label": "Hash de transacción", "tx.placeholder": "0x…", "tx.check": "Verificar",
    "footer": "Ajolopeso · Creado por José Roberto de la Vega Arvizu", "footer.refunds": "Los pagos confirmados en blockchain no se pueden cancelar. Para devoluciones, contacta al comercio.",
    "loading": "Cargando la orden…", "fee.initial": "Se calculará antes de abrir tu cartera", "api.failed": "La solicitud al comercio falló.", "invalid.production": "Esta versión del checkout admite únicamente USDC nativo en Base mainnet. Confirma la red y el activo con el comercio.", "invalid.testnet": "La orden sandbox no contiene metadatos de testnet válidos. No envíes fondos y contacta al comercio.", "testnet.warning": "SANDBOX / TESTNET: este token no tiene valor monetario. Confirma red, dirección del token, cantidad y destinatario en tu cartera. Cambia manualmente a la red de prueba indicada; el checkout no cambiará tu cartera.", "testnet.nativeGas": "token nativo de prueba",
    "status.confirmed": "Pago confirmado. Conserva el comprobante de la transacción.", "receipt.link": "Ver transacción en BaseScan", "order.changed": "La orden cambió, venció o está pausada. Revisa sus datos antes de pagar.", "status.expired": "La orden venció. Solicita una nueva al comercio.", "status.cancelled": "La orden fue cancelada por el comercio.",
    "status.paused.submitted": "Los pagos nuevos están pausados. Puedes consultar el hash ya enviado; no envíes otra transferencia.", "status.paused": "Los pagos están pausados por el comercio. No envíes fondos; contacta al comercio que creó la orden.",
    "status.ready.submitted": "Transacción enviada; esperando confirmaciones…", "status.ready": "Orden lista. Revisa los datos y paga desde tu cartera.",
    "wallet.missing": "No se detectó una cartera EVM compatible en este navegador. Abre el enlace en el navegador de tu cartera o verifica un hash en el campo inferior.", "wallet.no.account": "La cartera no devolvió una cuenta para pagar.", "wallet.choose.label": "Elige una cartera", "wallet.selection.note": "Si hay varias carteras instaladas, confirma cuál quieres usar.", "wallet.none.detected": "No se detectó una cartera compatible. Abre este enlace desde una cartera EVM o verifica el hash de una transferencia existente.",
    "wallet.wrong.payer": "La orden está vinculada a otra dirección pagadora.", "fee.calculating": "Calculando el coste estimado de red antes de abrir la cartera…", "fee.review": "La estimación de Base incluye una cota del dato L1. Revisa en tu cartera el token, el importe, la red y la comisión exacta.",
    "fee.unavailable": "No disponible; revisa el importe final en tu cartera", "fee.unavailable.status": "No se pudo estimar el gas con la cartera. Revisa la comisión que muestre la cartera antes de firmar; cancela si no aparece.",
    "fee.includes.base.l1": "incluye datos L1 estimados", "payment.confirm": "Confirma la transferencia de USDC en tu cartera. Revisa el token, el importe y la red.", "tx.invalid": "Introduce un hash EVM válido de 32 bytes.", "tx.verifying": "Verificando la transacción en Base…", "tx.confirmed": "Pago confirmado.",
    "tx.pending": "Pago enviado; confirmaciones {confirmations}/{required}.", "tx.awaiting.finality": "Pago incluido ({confirmations}/{required} confirmaciones); Base aún espera la finalidad de la red. No envíes otra transferencia.", "tx.canonicality.pending": "La red está comprobando la canonicalidad del bloque del pago. No envíes otra transferencia.", "tx.rpc.disagreement": "Los nodos aún no coinciden en los datos del pago. Seguiremos revisando el mismo hash; no envíes otra transferencia.", "verify.retry": "La verificación sigue pendiente por una demora del nodo. El checkout volverá a comprobar el mismo hash; no envíes otra transferencia.", "tx.confirmed.testnet": "Pago de prueba confirmado en testnet; no es un pago con valor real.", "receipt.testnet": "Hash de testnet", "copy.failed": "No se pudo copiar la dirección; selecciónala manualmente.", "copy.success": "Dirección copiada.", "link.success": "Enlace de esta orden copiado.", "link.failed": "No se pudo copiar el enlace de pago; usa el código QR.",
    "order.invalid": "El enlace de pago no incluye una orden válida. Pide al comercio un enlace nuevo.", "api.https": "El comercio aún no configuró un endpoint HTTPS para el checkout.", "load.failed": "No se pudo cargar la orden.", "wallet.failed": "No se pudo iniciar el pago.", "verify.failed": "No se pudo verificar el pago.", "language": "English"
  },
  en: {
    "router.fee.approve": "Approval",
    "router.fee.pay": "Payment",
    "router.fee.unavailable": "The cost of this operation could not be estimated. No signature was requested for this operation. If you already approved USDC, review the allowance in your wallet before retrying.",
    "router.reset": "The existing allowance differs. Review and revoke it in your wallet before continuing.",
    "router.approve": "Review the exact USDC allowance for the router. Payment will be requested separately.",
    "router.approval.pending": "Approval was not confirmed. Check its status in your wallet before continuing.",
    "router.pay": "Confirm the invoice payment to the merchant in your wallet.",
    "authorization.notice": "In production, after transferring you sign a message to associate the payment with this order. It does not authorize fund movements.",
    "wallet.eoa.required": "This flow requires a compatible EVM signing account. Do not send from a contract account.",
    "authorization.request": "Sign the order reconciliation message. It does not authorize another transfer. If you cancel, keep the hash and verify it again.",
    "authorization.resume": "To resume reconciliation, verify the hash and sign with the account that paid. Do not pay again.",
    "authorization.expired": "This order expired. If you paid before expiry, verify the hash with the same wallet. Do not send another transfer.",
    "brand.subtitle": "Merchant payment", "eyebrow": "CRYPTO PAYMENT", "title": "Pay with USDC", "testnet.title": "Test with valueless {symbol}", "qr.title": "Ajolopeso payment link",
    "intro": "Check the network, amount, and recipient before confirming.", "qr.alt": "Payment link QR code; it provides limited access to this order",
    "qr.heading": "Open this payment on another device", "qr.copy": "Scan this code with your camera and continue in a browser with your wallet. The link grants access to this order only.",
    "copy.link": "Copy payment link", "field.amount": "Amount", "field.network": "Network", "field.fee": "Estimated gas", "field.recipient": "Recipient", "copy": "Copy", "field.expires": "Expires",
    "pay": "Connect wallet and pay", "wallet.safety": "The estimate includes network fee components the checkout can query; on Base, L1 data publication is an estimated upper bound and can change. Your wallet shows the exact fee: confirm the final cost and transfer details there before signing. Ajolopeso will never ask for your recovery phrase.",
    "manual.summary": "I have paid or want to check a transaction", "tx.label": "Transaction hash", "tx.placeholder": "0x…", "tx.check": "Verify",
    "footer": "Ajolopeso · Created by José Roberto de la Vega Arvizu", "footer.refunds": "Confirmed blockchain payments cannot be cancelled. Contact the merchant about refunds.",
    "loading": "Loading order…", "fee.initial": "Calculated before opening your wallet", "api.failed": "The merchant request failed.", "invalid.production": "This checkout supports native USDC on Base mainnet only. Confirm the network and asset with the merchant.", "invalid.testnet": "This sandbox order has invalid testnet metadata. Do not send funds; contact the merchant.", "testnet.warning": "SANDBOX / TESTNET: this token has no monetary value. Check the test network, token address, amount, and recipient in your wallet. Switch manually to the listed test network; checkout will not change your wallet.", "testnet.nativeGas": "testnet native token",
    "status.confirmed": "Payment confirmed. Keep the transaction receipt.", "receipt.link": "View transaction on BaseScan", "order.changed": "The order changed, expired or is paused. Review its details before paying.", "status.expired": "The order expired. Ask the merchant for a new one.", "status.cancelled": "The merchant cancelled this order.",
    "status.paused.submitted": "New payments are paused. You can check the submitted hash; do not send another transfer.", "status.paused": "Payments are paused by the merchant. Do not send funds; contact the merchant who created this order.",
    "status.ready.submitted": "Transaction submitted; waiting for confirmations…", "status.ready": "Order ready. Review the details and pay from your wallet.",
    "wallet.missing": "No compatible EVM wallet was detected in this browser. Open this link in your wallet browser or verify a hash in the field below.", "wallet.no.account": "The wallet did not return an account to pay from.", "wallet.choose.label": "Choose a wallet", "wallet.selection.note": "If multiple wallets are installed, confirm which one you want to use.", "wallet.none.detected": "No compatible wallet was detected. Open this link from an EVM wallet or verify the hash of an existing transfer.",
    "wallet.wrong.payer": "This order is linked to a different payer address.", "fee.calculating": "Estimating the network fee before opening your wallet…", "fee.review": "The Base estimate includes an L1 data-fee bound. Review the token, amount, network, and exact fee in your wallet.",
    "fee.unavailable": "Unavailable; check the final fee in your wallet", "fee.unavailable.status": "The wallet could not estimate gas. Review the fee shown by your wallet before signing; cancel if no fee is shown.",
    "fee.includes.base.l1": "includes estimated L1 data fee", "payment.confirm": "Confirm the USDC transfer in your wallet. Check the token, amount, and network.", "tx.invalid": "Enter a valid 32-byte EVM transaction hash.", "tx.verifying": "Checking the transaction on Base…", "tx.confirmed": "Payment confirmed.",
    "tx.pending": "Payment submitted; confirmations {confirmations}/{required}.", "tx.awaiting.finality": "Payment included ({confirmations}/{required} confirmations); Base is still waiting for network finality. Do not send another transfer.", "tx.canonicality.pending": "The network is checking whether the payment block is canonical. Do not send another transfer.", "tx.rpc.disagreement": "The nodes do not agree on the payment data yet. We will keep checking the same hash; do not send another transfer.", "verify.retry": "Verification is waiting on a node response. Checkout will retry the same hash; do not send another transfer.", "tx.confirmed.testnet": "Test payment confirmed on testnet; it is not a real-value payment.", "receipt.testnet": "Testnet hash", "copy.failed": "Could not copy the address; select it manually.", "copy.success": "Address copied.", "link.success": "Order link copied.", "link.failed": "Could not copy the payment link; use the QR code.",
    "order.invalid": "The payment link does not include a valid order. Ask the merchant for a new link.", "api.https": "The merchant has not configured an HTTPS checkout endpoint yet.", "load.failed": "Could not load the order.", "wallet.failed": "Could not start the payment.", "verify.failed": "Could not verify the payment.", "language": "Español"
  }
};

export function chooseCheckoutLanguage(search = "", browserLanguage = "") {
  const selected = new URLSearchParams(search).get("lang");
  if (selected === "es" || selected === "en") return selected;
  return String(browserLanguage).toLowerCase().startsWith("en") ? "en" : "es";
}

export function checkoutMessage(language, key, values = {}) {
  let message = messages[language]?.[key] ?? messages.es[key] ?? key;
  for (const [name, value] of Object.entries(values)) message = message.replaceAll(`{${name}}`, String(value));
  return message;
}

export function applyCheckoutLanguage(language, root = document) {
  root.documentElement.lang = language;
  root.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = checkoutMessage(language, node.dataset.i18n); });
  root.querySelectorAll("[data-i18n-attr]").forEach((node) => {
    const [attribute, key] = node.dataset.i18nAttr.split(":", 2);
    node.setAttribute(attribute, checkoutMessage(language, key));
  });
}
