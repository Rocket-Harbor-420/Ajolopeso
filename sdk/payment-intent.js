export const ARBITRUM_SEPOLIA_CHAIN_ID = 421614;
const TRANSPORT_PREFIX = "AJOP1:";
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;
const SIGNATURE_RE = /^0x[0-9a-fA-F]{130}$/;

function checkedAddress(value, label) {
  if (typeof value !== "string" || !ADDRESS_RE.test(value)) throw new Error(`${label} must be an EVM address.`);
  return value;
}

function checkedUint(value, bits, label) {
  let number;
  try {
    number = BigInt(value);
  } catch {
    throw new Error(`${label} must be an unsigned integer.`);
  }
  if (number < 0n || number >= (1n << BigInt(bits))) throw new Error(`${label} is outside uint${bits}.`);
  return number.toString();
}

export function createPaymentIntentTypedData({ token, payer, recipient, amountAtomic, orderNonce, expiresAt, orderHash }) {
  if (!BYTES32_RE.test(orderHash ?? "")) throw new Error("orderHash must be bytes32.");
  const amount = checkedUint(amountAtomic, 256, "Amount");
  if (amount === "0") throw new Error("Amount must be greater than zero.");
  return {
    domain: {
      name: "AjolopesoPaymentIntent",
      version: "1",
      chainId: ARBITRUM_SEPOLIA_CHAIN_ID,
      verifyingContract: checkedAddress(token, "Token"),
    },
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      PaymentIntent: [
        { name: "payer", type: "address" },
        { name: "recipient", type: "address" },
        { name: "amount", type: "uint256" },
        { name: "orderNonce", type: "uint256" },
        { name: "expiresAt", type: "uint64" },
        { name: "orderHash", type: "bytes32" },
      ],
    },
    primaryType: "PaymentIntent",
    message: {
      payer: checkedAddress(payer, "Payer"),
      recipient: checkedAddress(recipient, "Recipient"),
      amount,
      orderNonce: checkedUint(orderNonce, 256, "Order nonce"),
      expiresAt: checkedUint(expiresAt, 64, "Expiry"),
      orderHash: orderHash.toLowerCase(),
    },
  };
}

export async function signPaymentIntent(provider, typedData) {
  if (!provider?.request) throw new Error("Connect a wallet that supports EIP-712 signing.");
  if (typedData?.primaryType !== "PaymentIntent" || typedData?.domain?.chainId !== ARBITRUM_SEPOLIA_CHAIN_ID) {
    throw new Error("Payment intent must use the Ajolopeso Arbitrum Sepolia domain.");
  }
  const safeTypedData = createPaymentIntentTypedData({
    token: typedData.domain.verifyingContract,
    payer: typedData.message?.payer,
    recipient: typedData.message?.recipient,
    amountAtomic: typedData.message?.amount,
    orderNonce: typedData.message?.orderNonce,
    expiresAt: typedData.message?.expiresAt,
    orderHash: typedData.message?.orderHash,
  });
  if (typedData.domain.name !== safeTypedData.domain.name
    || typedData.domain.version !== safeTypedData.domain.version
    || typedData.domain.verifyingContract.toLowerCase() !== safeTypedData.domain.verifyingContract.toLowerCase()
    || JSON.stringify(typedData.types?.PaymentIntent) !== JSON.stringify(safeTypedData.types.PaymentIntent)
    || JSON.stringify(typedData.types?.EIP712Domain) !== JSON.stringify(safeTypedData.types.EIP712Domain)) {
    throw new Error("Payment intent must use the canonical Ajolopeso typed-data schema.");
  }
  if (BigInt(safeTypedData.message.expiresAt) <= BigInt(Math.floor(Date.now() / 1000))) {
    throw new Error("Payment intent has expired.");
  }
  const payer = safeTypedData.message.payer;
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  const signer = accounts?.[0];
  if (!signer || signer.toLowerCase() !== payer.toLowerCase()) throw new Error("The connected wallet does not match the intent payer.");
  const signature = await provider.request({
    method: "eth_signTypedData_v4",
    params: [signer, JSON.stringify(safeTypedData)],
  });
  if (typeof signature !== "string" || !SIGNATURE_RE.test(signature)) throw new Error("Wallet returned an invalid EIP-712 signature.");
  return signature;
}

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodePaymentIntentForTransport({ token, typedData, signature }) {
  if (!SIGNATURE_RE.test(signature ?? "")) throw new Error("A 65-byte EIP-712 signature is required.");
  const envelope = {
    version: 1,
    type: "ajolopeso.payment-intent",
    state: "pending",
    chainId: ARBITRUM_SEPOLIA_CHAIN_ID,
    token: checkedAddress(token, "Token"),
    typedData,
    signature,
  };
  return `${TRANSPORT_PREFIX}${toBase64Url(JSON.stringify(envelope))}`;
}

export function decodePaymentIntentFromTransport(payload, { now = Math.floor(Date.now() / 1000) } = {}) {
  if (typeof payload !== "string" || !payload.startsWith(TRANSPORT_PREFIX)) throw new Error("Unsupported Ajolopeso payment-intent payload.");
  let envelope;
  try {
    envelope = JSON.parse(fromBase64Url(payload.slice(TRANSPORT_PREFIX.length)));
  } catch {
    throw new Error("Payment-intent payload is not valid encoded JSON.");
  }
  if (envelope?.version !== 1 || envelope.type !== "ajolopeso.payment-intent" || envelope.chainId !== ARBITRUM_SEPOLIA_CHAIN_ID) {
    throw new Error("Payment-intent version or chain is unsupported.");
  }
  const token = checkedAddress(envelope.token, "Token");
  const typedData = envelope.typedData;
  if (typedData?.domain?.name !== "AjolopesoPaymentIntent"
    || typedData?.domain?.version !== "1"
    || typedData?.domain?.chainId !== ARBITRUM_SEPOLIA_CHAIN_ID
    || typedData?.domain?.verifyingContract?.toLowerCase() !== token.toLowerCase()
    || typedData?.primaryType !== "PaymentIntent") {
    throw new Error("Typed-data domain does not match the envelope.");
  }
  const expectedTypedData = createPaymentIntentTypedData({
    token,
    payer: typedData.message?.payer,
    recipient: typedData.message?.recipient,
    amountAtomic: typedData.message?.amount,
    orderNonce: typedData.message?.orderNonce,
    expiresAt: typedData.message?.expiresAt,
    orderHash: typedData.message?.orderHash,
  });
  if (JSON.stringify(typedData.types?.PaymentIntent) !== JSON.stringify(expectedTypedData.types.PaymentIntent)
    || JSON.stringify(typedData.types?.EIP712Domain) !== JSON.stringify(expectedTypedData.types.EIP712Domain)) {
    throw new Error("Payment-intent typed-data schema is unsupported.");
  }
  if (!SIGNATURE_RE.test(envelope.signature ?? "")) throw new Error("Payment-intent signature is invalid.");
  const expiry = BigInt(expectedTypedData.message.expiresAt);
  if (expiry <= BigInt(now)) throw new Error("Payment intent has expired.");
  return { ...envelope, typedData: expectedTypedData, state: "pending" };
}
