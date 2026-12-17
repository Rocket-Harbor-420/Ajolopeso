// A human-readable, order-scoped EIP-191 message. This does not authorize a transfer.
export function paymentAuthorizationMessage(order, transactionHash) {
  const address = value => typeof value === "string" && /^0x[0-9a-f]{40}$/i.test(value);
  const hash = value => typeof value === "string" && /^0x[0-9a-f]{64}$/i.test(value);
  if (!order || typeof order.id !== "string" || !/^[a-z0-9-]{1,80}$/i.test(order.id) ||
      !Number.isSafeInteger(Number(order.chainId)) || Number(order.chainId) <= 0 ||
      !address(order.tokenAddress) || !address(order.recipient) || !hash(order.orderHash) ||
      typeof order.amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(order.amountAtomic) || !hash(transactionHash)) {
    throw new Error("invalid_payment_authorization_context");
  }
  return ["Ajolopeso payment reconciliation v1", "This message only associates an existing payment with this order. It does not authorize a transfer.",
    `Order: ${order.id}`, `Order hash: ${order.orderHash.toLowerCase()}`, `Chain ID: ${Number(order.chainId)}`,
    `Token: ${order.tokenAddress.toLowerCase()}`, `Recipient: ${order.recipient.toLowerCase()}`,
    `Amount (atomic): ${order.amountAtomic}`, `Transaction: ${transactionHash.toLowerCase()}`].join("\n");
}

// Request only a personal message signature. The caller handles the transfer separately.
export async function requestPaymentAuthorization(provider, order, transactionHash) {
  const message = paymentAuthorizationMessage(order, transactionHash);
  if (!provider || typeof provider.request !== "function") throw new Error("payment_wallet_unavailable");
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  const account = accounts?.[0];
  if (typeof account !== "string" || !/^0x[0-9a-f]{40}$/i.test(account)) throw new Error("payment_wallet_account_unavailable");
  const bytes = new TextEncoder().encode(message);
  const hex = "0x" + Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  const signature = await provider.request({ method: "personal_sign", params: [hex, account] });
  if (typeof signature !== "string" || !/^0x[0-9a-f]{130}$/i.test(signature)) throw new Error("invalid_payment_wallet_signature");
  return signature;
}
