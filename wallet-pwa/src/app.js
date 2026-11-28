import {
  createPublicClient,
  createWalletClient,
  formatEther,
  formatUnits,
  http,
  isAddress,
  parseEther,
  parseUnits,
} from "viem";
import { arbitrumSepolia } from "viem/chains";
import { initializeDexPanel, lockDexPanel } from "./dex.js";
import {
  english,
  generateMnemonic,
  mnemonicToAccount,
  privateKeyToAccount,
} from "viem/accounts";
import QRCode from "qrcode-generator";

const VAULT_KEY = "ajolopeso.wallet.vault.v1";
const VAULT_AAD = "ajolopeso-wallet-vault-v1";
const TOKEN_ADDRESS_KEY = "ajolopeso.wallet.arbitrum-sepolia.test-token.v2";
const KDF_ITERATIONS = 600_000;
const RPC_URL = "https://sepolia-rollup.arbitrum.io/rpc";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ERC20_ABI = [
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string", name: "" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8", name: "" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address", name: "account" }], outputs: [{ type: "uint256", name: "" }] },
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ type: "address", name: "to" }, { type: "uint256", name: "value" }], outputs: [{ type: "bool", name: "" }] },
];
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const $ = (id) => document.getElementById(id);
const gate = $("vault-gate");
const walletView = $("wallet-view");
const gateStatus = $("gate-status");
const walletStatus = $("wallet-status");
const publicClient = createPublicClient({ chain: arbitrumSepolia, transport: http(RPC_URL) });

let sessionAccount = null;
let sessionSecret = null;
let sessionKind = null;
let pendingTransfer = null;
let selectedToken = null;
let pendingTokenTransfer = null;
let installPrompt = null;
let sessionVersion = 0;
let tokenRequestVersion = 0;

function isCurrentSession(version, account) {
  return version === sessionVersion && account === sessionAccount;
}

function setStatus(element, message, kind = "") {
  element.textContent = message;
  element.dataset.kind = kind;
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function deriveAesKey(password, salt) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: KDF_ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptVault(secret, kind, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const plaintext = encoder.encode(JSON.stringify({ secret, kind }));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(VAULT_AAD) },
    key,
    plaintext,
  );
  localStorage.setItem(VAULT_KEY, JSON.stringify({
    version: 1,
    kdf: "PBKDF2-HMAC-SHA-256",
    iterations: KDF_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  }));
}

async function decryptVault(password) {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) throw new Error("No se encontró una bóveda local.");
  const vault = JSON.parse(raw);
  if (vault.version !== 1 || vault.kdf !== "PBKDF2-HMAC-SHA-256" || vault.iterations !== KDF_ITERATIONS) {
    throw new Error("El formato de esta bóveda no es compatible.");
  }
  const salt = base64ToBytes(vault.salt);
  const iv = base64ToBytes(vault.iv);
  const key = await deriveAesKey(password, salt);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(VAULT_AAD) },
    key,
    base64ToBytes(vault.ciphertext),
  );
  const data = JSON.parse(decoder.decode(plaintext));
  if (typeof data.secret !== "string" || !["mnemonic", "privateKey"].includes(data.kind)) {
    throw new Error("La bóveda no contiene una recuperación válida.");
  }
  return data;
}

function accountFromSecret(secret, kind) {
  if (kind === "mnemonic") return mnemonicToAccount(secret);
  if (kind === "privateKey") return privateKeyToAccount(secret);
  throw new Error("Formato de recuperación desconocido.");
}

function setVaultGate() {
  const exists = Boolean(localStorage.getItem(VAULT_KEY));
  $("unlock-form").hidden = !exists;
  $("setup-forms").hidden = exists;
  walletView.hidden = true;
  gate.hidden = false;
  $("lock").hidden = true;
}

function renderQr(address) {
  const qr = QRCode(0, "M");
  qr.addData(address);
  qr.make();
  const image = document.createElement("img");
  image.src = qr.createDataURL(6, 4);
  image.alt = "Código QR de la dirección de prueba";
  image.width = 216;
  image.height = 216;
  const container = $("receive-qr");
  container.replaceChildren(image);
}

async function refreshBalance() {
  if (!sessionAccount) return;
  const requestVersion = sessionVersion;
  const account = sessionAccount;
  $("refresh").disabled = true;
  try {
    const balance = await publicClient.getBalance({ address: account.address });
    if (!isCurrentSession(requestVersion, account)) return;
    $("balance").textContent = `${formatEther(balance)} SepoliaETH`;
    setStatus(walletStatus, "Saldo de Arbitrum Sepolia actualizado. Es ETH de prueba, sin valor previsto.");
  } catch {
    if (!isCurrentSession(requestVersion, account)) return;
    $("balance").textContent = "Sin conexión";
    setStatus(walletStatus, "No se pudo consultar Arbitrum Sepolia. La bóveda sigue disponible sin conexión.", "error");
  } finally {
    if (isCurrentSession(requestVersion, account)) $("refresh").disabled = false;
  }
}

function showTransactionLink(hash, prefix) {
  const link = document.createElement("a");
  link.href = `https://sepolia.arbiscan.io/tx/${hash}`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = `Ver transacción ${hash}`;
  walletStatus.replaceChildren(document.createTextNode(prefix), link);
}

function openWallet(secret, kind, account, showBackup) {
  sessionVersion += 1;
  tokenRequestVersion += 1;
  sessionSecret = secret;
  sessionKind = kind;
  sessionAccount = account;
  gate.hidden = true;
  walletView.hidden = false;
  $("lock").hidden = false;
  $("address").textContent = account.address;
  renderQr(account.address);
  $("backup-reminder").hidden = !showBackup;
  $("secret-display").hidden = true;
  $("secret-display").textContent = "";
  $("copy-secret").hidden = true;
  $("backup-done").hidden = true;
  $("show-secret").hidden = false;
  $("confirmation").hidden = true;
  $("token-confirmation").hidden = true;
  $("refresh").disabled = false;
  $("load-token").disabled = false;
  $("send-now").disabled = false;
  $("token-send-now").disabled = false;
  setStatus(walletStatus, "Bóveda desbloqueada en este dispositivo. Solo Arbitrum Sepolia.");
  initializeDexPanel(account);
  refreshBalance();
  loadSavedToken();
}

function formatTokenAmount(amount, decimals) {
  const formatted = formatUnits(amount, decimals);
  if (!formatted.includes(".")) return formatted;
  return formatted.replace(/0+$/, "").replace(/\.$/, "");
}

async function refreshTokenBalance() {
  if (!sessionAccount || !selectedToken) return;
  const requestVersion = sessionVersion;
  const account = sessionAccount;
  const token = selectedToken;
  try {
    const balance = await publicClient.readContract({
      address: token.address,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [account.address],
    });
    if (!isCurrentSession(requestVersion, account) || selectedToken !== token) return;
    $("token-balance").textContent = `${formatTokenAmount(balance, token.decimals)} ${token.symbol}`;
    setStatus($("token-status"), `Saldo consultado en Arbitrum Sepolia · ${token.address}`);
  } catch (error) {
    if (!isCurrentSession(requestVersion, account) || selectedToken !== token) return;
    $("token-balance").textContent = "Sin conexión";
    setStatus($("token-status"), error.shortMessage || error.message || "No se pudo consultar el token.", "error");
  }
}

async function loadToken(addressInput = $("token-address").value.trim(), { persist = true } = {}) {
  if (!sessionAccount) throw new Error("Desbloquea la cartera primero.");
  const requestVersion = sessionVersion;
  const requestId = ++tokenRequestVersion;
  const account = sessionAccount;
  if (!isAddress(addressInput)) throw new Error("La dirección del contrato no es válida.");
  const address = addressInput.toLowerCase();
  let bytecode;
  let symbol;
  let rawDecimals;
  let balance;
  try {
    bytecode = await publicClient.getBytecode({ address });
    if (!bytecode || bytecode === "0x") throw new Error("No hay un contrato en esa dirección de Arbitrum Sepolia.");
    [symbol, rawDecimals, balance] = await Promise.all([
      publicClient.readContract({ address, abi: ERC20_ABI, functionName: "symbol" }),
      publicClient.readContract({ address, abi: ERC20_ABI, functionName: "decimals" }),
      publicClient.readContract({ address, abi: ERC20_ABI, functionName: "balanceOf", args: [account.address] }),
    ]);
  } catch (error) {
    if (requestVersion !== sessionVersion || requestId !== tokenRequestVersion || account !== sessionAccount) return false;
    throw error;
  }
  if (requestVersion !== sessionVersion || requestId !== tokenRequestVersion || account !== sessionAccount) return false;
  const decimals = Number(rawDecimals);
  if (typeof symbol !== "string" || !symbol.trim() || symbol.length > 32) throw new Error("El contrato devolvió un símbolo no compatible.");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error("El contrato devolvió decimales no compatibles.");

  selectedToken = { address, symbol: symbol.trim(), decimals };
  if (persist) {
    try { localStorage.setItem(TOKEN_ADDRESS_KEY, address); } catch {}
  }
  $("token-symbol").textContent = selectedToken.symbol;
  $("token-balance").textContent = `${formatTokenAmount(balance, decimals)} ${selectedToken.symbol}`;
  $("token-summary").hidden = false;
  $("token-send-form").hidden = false;
  $("token-status").dataset.kind = "";
  setStatus($("token-status"), `Token de prueba cargado · ${address}`);
  return true;
}

async function loadSavedToken() {
  let address = "";
  try { address = localStorage.getItem(TOKEN_ADDRESS_KEY) || ""; } catch {}
  if (!address) return;
  $("token-address").value = address;
  try {
    await loadToken(address, { persist: false });
  } catch (error) {
    selectedToken = null;
    $("token-summary").hidden = true;
    $("token-send-form").hidden = true;
    setStatus($("token-status"), error.shortMessage || error.message || "No se pudo cargar el token guardado.", "error");
  }
}

function validatePassword(password) {
  if (password.length < 12) throw new Error("Usa una contraseña de al menos 12 caracteres.");
  if (password.length > 512) throw new Error("La contraseña es demasiado larga.");
}

$("create-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(gateStatus, "Generando y cifrando una frase nueva…");
  const password = $("create-password").value;
  try {
    validatePassword(password);
    if (password !== $("create-password-confirm").value) throw new Error("Las contraseñas no coinciden.");
    const secret = generateMnemonic(english, 128);
    const account = mnemonicToAccount(secret);
    await encryptVault(secret, "mnemonic", password);
    $("create-password").value = "";
    $("create-password-confirm").value = "";
    openWallet(secret, "mnemonic", account, true);
  } catch (error) {
    setStatus(gateStatus, error.message || "No se pudo crear la bóveda.", "error");
  }
});

$("import-kind").addEventListener("change", () => {
  const mnemonic = $("import-kind").value === "mnemonic";
  $("import-secret").placeholder = mnemonic ? "12 o 24 palabras" : "0x seguido de 64 dígitos hexadecimales";
});

$("import-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(gateStatus, "Validando y cifrando la recuperación…");
  const kind = $("import-kind").value;
  let secret = $("import-secret").value.trim();
  const password = $("import-password").value;
  try {
    validatePassword(password);
    if (kind === "mnemonic") secret = secret.toLowerCase().split(/\s+/).join(" ");
    if (kind === "privateKey") {
      const raw = secret.replace(/^0x/i, "");
      if (!/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error("La clave privada debe tener exactamente 64 dígitos hexadecimales.");
      secret = `0x${raw}`;
    }
    const account = accountFromSecret(secret, kind);
    await encryptVault(secret, kind, password);
    $("import-secret").value = "";
    $("import-password").value = "";
    openWallet(secret, kind, account, true);
  } catch (error) {
    setStatus(gateStatus, error.message || "No se pudo importar la recuperación.", "error");
  }
});

$("unlock-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(gateStatus, "Descifrando bóveda…");
  const button = $("unlock-form").querySelector("button[type='submit']");
  button.disabled = true;
  try {
    const data = await decryptVault($("unlock-password").value);
    const account = accountFromSecret(data.secret, data.kind);
    $("unlock-password").value = "";
    openWallet(data.secret, data.kind, account, false);
  } catch {
    setStatus(gateStatus, "No se pudo abrir la bóveda. Revisa la contraseña o usa tu respaldo.", "error");
  } finally {
    button.disabled = false;
  }
});

$("lock").addEventListener("click", () => {
  sessionVersion += 1;
  tokenRequestVersion += 1;
  sessionSecret = null;
  sessionKind = null;
  sessionAccount = null;
  pendingTransfer = null;
  pendingTokenTransfer = null;
  selectedToken = null;
  lockDexPanel();
  $("secret-display").textContent = "";
  $("secret-display").hidden = true;
  $("confirmation").hidden = true;
  $("token-confirmation").hidden = true;
  $("token-summary").hidden = true;
  $("token-send-form").hidden = true;
  $("token-balance").textContent = "—";
  $("wallet-status").textContent = "";
  setVaultGate();
  setStatus(gateStatus, "Cartera cerrada. La bóveda cifrada permanece en este navegador.");
});

$("refresh").addEventListener("click", refreshBalance);

$("load-token").addEventListener("click", async () => {
  const requestVersion = sessionVersion;
  tokenRequestVersion += 1;
  const button = $("load-token");
  selectedToken = null;
  pendingTokenTransfer = null;
  $("token-summary").hidden = true;
  $("token-send-form").hidden = true;
  $("token-confirmation").hidden = true;
  try { localStorage.removeItem(TOKEN_ADDRESS_KEY); } catch {}
  button.disabled = true;
  setStatus($("token-status"), "Comprobando contrato en Arbitrum Sepolia…");
  try {
    await loadToken();
  } catch (error) {
    if (requestVersion !== sessionVersion) return;
    selectedToken = null;
    $("token-summary").hidden = true;
    $("token-send-form").hidden = true;
    setStatus($("token-status"), error.shortMessage || error.message || "No se pudo cargar el token.", "error");
  } finally {
    if (requestVersion === sessionVersion) button.disabled = false;
  }
});

$("refresh-token").addEventListener("click", refreshTokenBalance);

$("copy-address").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(sessionAccount.address);
    setStatus(walletStatus, "Dirección copiada.");
  } catch {
    setStatus(walletStatus, "No se pudo copiar. Selecciona la dirección manualmente.", "error");
  }
});

$("show-secret").addEventListener("click", () => {
  if (!sessionSecret) return;
  $("secret-display").textContent = sessionSecret;
  $("secret-display").hidden = false;
  $("copy-secret").hidden = false;
  $("backup-done").hidden = false;
  $("show-secret").hidden = true;
});

$("copy-secret").addEventListener("click", async () => {
  if (!sessionSecret) return;
  try {
    await navigator.clipboard.writeText(sessionSecret);
    setStatus(walletStatus, "Respaldo copiado. Guárdalo fuera de este dispositivo y borra el portapapeles cuando termines.");
  } catch {
    setStatus(walletStatus, "No se pudo copiar. Anota el respaldo en un lugar seguro.", "error");
  }
});

$("backup-done").addEventListener("click", () => {
  $("backup-reminder").hidden = true;
  setStatus(walletStatus, "Respaldo confirmado por ti. La frase/clave sigue solo en memoria mientras la cartera esté abierta.");
});

$("send-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const requestVersion = sessionVersion;
  const account = sessionAccount;
  pendingTransfer = null;
  $("confirmation").hidden = true;
  setStatus(walletStatus, "Calculando el costo máximo estimado…");
  const recipient = $("recipient").value.trim();
  const amountText = $("amount").value.trim();
  try {
    if (!account) throw new Error("Desbloquea la cartera primero.");
    if (!isAddress(recipient)) throw new Error("La dirección de destino no es válida.");
    const value = parseEther(amountText);
    if (value <= 0n) throw new Error("El importe debe ser mayor que cero.");
    const [gas, fees] = await Promise.all([
      publicClient.estimateGas({ account, to: recipient, value }),
      publicClient.estimateFeesPerGas(),
    ]);
    if (!isCurrentSession(requestVersion, account)) return;
    const feePerGas = fees.maxFeePerGas ?? fees.gasPrice;
    if (feePerGas === undefined) throw new Error("La red no devolvió una tarifa para estimar el gas.");
    const maxFee = gas * feePerGas;
    pendingTransfer = { to: recipient, value };
    $("confirm-to").textContent = recipient;
    $("confirm-amount").textContent = `${formatEther(value)} SepoliaETH`;
    $("confirm-fee").textContent = `hasta ${formatEther(maxFee)} SepoliaETH (${gas.toString()} gas × tarifa máxima)`;
    $("confirmation").hidden = false;
    setStatus(walletStatus, "Revisa la red, destino, importe y gas antes de firmar.");
  } catch (error) {
    if (requestVersion !== sessionVersion || account !== sessionAccount) return;
    setStatus(walletStatus, error.shortMessage || error.message || "No se pudo estimar la transferencia.", "error");
  }
});

$("cancel-send").addEventListener("click", () => {
  pendingTransfer = null;
  $("confirmation").hidden = true;
  setStatus(walletStatus, "Transferencia cancelada; no se firmó ni transmitió nada.");
});

$("send-now").addEventListener("click", async () => {
  if (!pendingTransfer || !sessionAccount) return;
  const requestVersion = sessionVersion;
  const account = sessionAccount;
  const transfer = pendingTransfer;
  const button = $("send-now");
  button.disabled = true;
  setStatus(walletStatus, "Firmando localmente y transmitiendo a Arbitrum Sepolia…");
  let submittedHash = null;
  let receiptReceived = false;
  try {
    const walletClient = createWalletClient({ account, chain: arbitrumSepolia, transport: http(RPC_URL) });
    const hash = await walletClient.sendTransaction({ account, ...transfer });
    submittedHash = hash;
    pendingTransfer = null;
    if (!isCurrentSession(requestVersion, account)) return;
    $("confirmation").hidden = true;
    showTransactionLink(hash, "Transacción enviada a Arbitrum Sepolia. ");
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (!isCurrentSession(requestVersion, account)) return;
    receiptReceived = true;
    if (receipt.status !== "success") throw new Error("La transacción se revirtió en Arbitrum Sepolia.");
    setStatus(walletStatus, `Transacción confirmada: ${hash}`);
    refreshBalance();
  } catch (error) {
    if (!isCurrentSession(requestVersion, account)) return;
    if (submittedHash && receiptReceived) {
      showTransactionLink(submittedHash, "El recibo confirma que la transacción se revirtió: ");
    }
    else if (submittedHash) showTransactionLink(submittedHash, "La transacción se transmitió; la confirmación aún no está disponible. ");
    else setStatus(walletStatus, error.shortMessage || error.message || "La red no confirmó el envío.", "error");
  } finally {
    if (isCurrentSession(requestVersion, account)) button.disabled = false;
  }
});

$("token-send-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const requestVersion = sessionVersion;
  const account = sessionAccount;
  const token = selectedToken;
  pendingTokenTransfer = null;
  $("token-confirmation").hidden = true;
  setStatus($("token-status"), "Calculando costo y verificando saldo…");
  const recipient = $("token-recipient").value.trim();
  const amountText = $("token-amount").value.trim();
  try {
    if (!account || !token) throw new Error("Carga un contrato ERC-20 primero.");
    if (!isAddress(recipient)) throw new Error("La dirección de destino no es válida.");
    const amount = parseUnits(amountText, token.decimals);
    if (amount <= 0n) throw new Error("El importe debe ser mayor que cero.");
    const balance = await publicClient.readContract({
      address: token.address,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [account.address],
    });
    if (!isCurrentSession(requestVersion, account) || selectedToken !== token) return;
    if (amount > balance) throw new Error(`Saldo insuficiente de ${token.symbol}.`);
    const [gas, fees] = await Promise.all([
      publicClient.estimateContractGas({
        account: account.address,
        address: token.address,
        abi: ERC20_ABI,
        functionName: "transfer",
        args: [recipient, amount],
      }),
      publicClient.estimateFeesPerGas(),
    ]);
    if (!isCurrentSession(requestVersion, account) || selectedToken !== token) return;
    const feePerGas = fees.maxFeePerGas ?? fees.gasPrice;
    if (feePerGas === undefined) throw new Error("La red no devolvió una tarifa para estimar el gas.");
    const maxFee = gas * feePerGas;
    pendingTokenTransfer = { token, recipient, amount };
    $("token-confirm-contract").textContent = token.address;
    $("token-confirm-to").textContent = recipient;
    $("token-confirm-amount").textContent = `${formatTokenAmount(amount, token.decimals)} ${token.symbol}`;
    $("token-confirm-fee").textContent = `hasta ${formatEther(maxFee)} SepoliaETH (${gas.toString()} gas × tarifa máxima)`;
    $("token-confirmation").hidden = false;
    setStatus($("token-status"), "Revisa red, contrato, destino, importe y gas antes de firmar.");
  } catch (error) {
    if (requestVersion !== sessionVersion || account !== sessionAccount || (token && selectedToken !== token)) return;
    setStatus($("token-status"), error.shortMessage || error.message || "No se pudo preparar la transferencia.", "error");
  }
});

$("cancel-token-send").addEventListener("click", () => {
  pendingTokenTransfer = null;
  $("token-confirmation").hidden = true;
  setStatus($("token-status"), "Transferencia cancelada; no se firmó ni transmitió nada.");
});

$("token-send-now").addEventListener("click", async () => {
  if (!pendingTokenTransfer || !sessionAccount) return;
  const requestVersion = sessionVersion;
  const account = sessionAccount;
  const transfer = pendingTokenTransfer;
  const button = $("token-send-now");
  button.disabled = true;
  setStatus($("token-status"), "Firmando localmente y transmitiendo a Arbitrum Sepolia…");
  let submittedHash = null;
  let receiptReceived = false;
  try {
    const { token, recipient, amount } = transfer;
    const walletClient = createWalletClient({ account, chain: arbitrumSepolia, transport: http(RPC_URL) });
    const hash = await walletClient.writeContract({
      account,
      address: token.address,
      abi: ERC20_ABI,
      functionName: "transfer",
      args: [recipient, amount],
    });
    submittedHash = hash;
    pendingTokenTransfer = null;
    if (!isCurrentSession(requestVersion, account)) return;
    $("token-confirmation").hidden = true;
    showTransactionLink(hash, "Transferencia ERC-20 enviada a Arbitrum Sepolia. ");
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (!isCurrentSession(requestVersion, account)) return;
    receiptReceived = true;
    if (receipt.status !== "success") throw new Error("La transacción ERC-20 se revirtió en Arbitrum Sepolia.");
    const indexedAddress = (address) => `0x${address.slice(2).toLowerCase().padStart(64, "0")}`;
    const expectedAmount = `0x${amount.toString(16).padStart(64, "0")}`;
    const matchingEvents = receipt.logs.filter((log) =>
      log.address.toLowerCase() === token.address
      && String(log.topics[0]).toLowerCase() === TRANSFER_TOPIC
      && String(log.topics[1]).toLowerCase() === indexedAddress(account.address)
      && String(log.topics[2]).toLowerCase() === indexedAddress(recipient)
      && String(log.data).toLowerCase() === expectedAmount,
    );
    if (matchingEvents.length !== 1) {
      throw new Error("El recibo no contiene exactamente la transferencia ERC-20 esperada.");
    }
    setStatus(walletStatus, `Transferencia confirmada: ${hash}`);
    await refreshTokenBalance();
  } catch (error) {
    if (!isCurrentSession(requestVersion, account)) return;
    if (submittedHash) {
      showTransactionLink(submittedHash, receiptReceived ? "El recibo llegó, pero la transferencia no pudo validarse. " : "La transferencia se transmitió; la confirmación aún no está disponible. ");
      setStatus($("token-status"), error.shortMessage || error.message || "No se pudo validar el recibo.", "error");
    }
    else setStatus($("token-status"), error.shortMessage || error.message || "La red no confirmó el envío.", "error");
  } finally {
    if (isCurrentSession(requestVersion, account)) button.disabled = false;
  }
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  $("install").hidden = false;
});

$("install").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $("install").hidden = true;
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
setVaultGate();
