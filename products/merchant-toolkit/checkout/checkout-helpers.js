export const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const ARC_USDC_ADDRESS = "0x3600000000000000000000000000000000000000";
export const BASE_GAS_PRICE_ORACLE = "0x420000000000000000000000000000000000000F";
const BASE_CHECKOUT_TX_SIZE_UPPER_BOUND = 512;

// Explicit production allowlist. The server must separately enable each network.
export function productionCheckoutNetwork(chainId) {
  if (Number(chainId) === 8453) return { name: "Base mainnet", token: BASE_USDC_ADDRESS, explorer: "https://basescan.org", gasSymbol: "ETH" };
  if (Number(chainId) === 5042) return { name: "Arc Mainnet", token: ARC_USDC_ADDRESS, explorer: "https://explorer.arc.io", gasSymbol: "USDC" };
  return null;
}

// Revalidate immediately before requesting a wallet transfer. The wallet may
// still remain open past expiry, so reconciliation must check block time too.
export function assertPayableOrder(displayed, fresh, now = Date.now()) {
  if (!displayed || !fresh || fresh.status !== "pending" || fresh.paymentsPaused || fresh.submittedTransactionHash) {
    throw new Error("order_not_payable");
  }
  const expiry = Date.parse(fresh.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= now) throw new Error("order_not_payable");
  for (const key of ["id", "chainId", "environment", "tokenAddress", "tokenSymbol", "tokenDecimals", "recipient", "amountAtomic", "expectedPayer", "expiresAt", "paymentMethod", "routerAddress", "routerState", "orderHash"]) {
    if ((displayed[key] ?? null) !== (fresh[key] ?? null)) throw new Error("order_not_payable");
  }
}

export async function assertCurrentWallet(provider, chainId, payer) {
  await ensureExactEvmChain(provider, Number(chainId));
  const accounts = await provider.request({ method: "eth_accounts" });
  if (!payer || accounts?.[0]?.toLowerCase() !== payer.toLowerCase()) throw new Error("wallet_wrong_payer");
}

export function encodeErc20Transfer(recipient, amountAtomic) {
  if (typeof recipient !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(recipient)) throw new Error("Invalid EVM recipient address.");
  if (typeof amountAtomic !== "string" || !/^[1-9][0-9]*$/.test(amountAtomic)) throw new Error("Payment amount must be a positive integer in token base units.");
  const amount = BigInt(amountAtomic);
  if (amount >= (1n << 256n)) throw new Error("Payment amount exceeds the ERC-20 uint256 limit.");
  return `0xa9059cbb${recipient.slice(2).toLowerCase().padStart(64, "0")}${amount.toString(16).padStart(64, "0")}`;
}

export function formatTokenAmount(amountAtomic, decimals) {
  if (typeof amountAtomic !== "string" || !/^(0|[1-9][0-9]*)$/.test(amountAtomic)) throw new Error("Invalid token amount.");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error("Invalid token decimals.");
  const amount = BigInt(amountAtomic);
  const scale = 10n ** BigInt(decimals);
  const whole = amount / scale;
  const fraction = (amount % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export async function estimateEvmNativeFee(provider, transaction) {
  if (!provider || typeof provider.request !== "function") throw new Error("An EVM wallet provider is required.");
  if (!transaction || typeof transaction !== "object" || !/^0x[0-9a-fA-F]{40}$/.test(transaction.from || "")
    || !/^0x[0-9a-fA-F]{40}$/.test(transaction.to || "")) throw new Error("Invalid EVM transaction for fee estimation.");
  const [gasLimitHex, gasPriceHex] = await Promise.all([
    provider.request({ method: "eth_estimateGas", params: [transaction] }),
    provider.request({ method: "eth_gasPrice" }),
  ]);
  if (typeof gasLimitHex !== "string" || !/^0x[0-9a-fA-F]+$/.test(gasLimitHex)
    || typeof gasPriceHex !== "string" || !/^0x[0-9a-fA-F]+$/.test(gasPriceHex)) throw new Error("Wallet returned an invalid gas estimate.");
  const gasLimit = BigInt(gasLimitHex);
  const gasPrice = BigInt(gasPriceHex);
  if (gasLimit <= 0n || gasPrice <= 0n) throw new Error("Wallet returned a zero gas estimate.");
  return (gasLimit * gasPrice).toString();
}

function encodeUint256Call(selector, value) {
  return `${selector}${BigInt(value).toString(16).padStart(64, "0")}`;
}

function parseRpcQuantity(value, label, { allowZero = false } = {}) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) throw new Error(`Wallet returned an invalid ${label}.`);
  const parsed = BigInt(value);
  if (!allowZero && parsed <= 0n) throw new Error(`Wallet returned a zero ${label}.`);
  return parsed;
}

/**
 * Estimate a Base Mainnet checkout transfer with the current L2 execution fee,
 * GasPriceOracle L1 data-fee upper bound, and operator fee. The 512-byte size
 * bound covers the supported fixed-size transfer and router calls. This
 * is still a quote, not the exact signed transaction fee; the wallet remains
 * authoritative before submission.
 */
export async function estimateBaseMainnetNativeFee(provider, transaction) {
  if (!provider || typeof provider.request !== "function") throw new Error("An EVM wallet provider is required.");
  if (!transaction || typeof transaction !== "object" || !/^0x[0-9a-fA-F]{40}$/.test(transaction.from || "")
    || String(transaction.to || "").toLowerCase() !== BASE_USDC_ADDRESS.toLowerCase()
    || transaction.value !== "0x0" || typeof transaction.data !== "string" || !/^0xa9059cbb[0-9a-fA-F]{128}$/.test(transaction.data)) {
    throw new Error("Base fee estimation only supports a zero-value native-USDC transfer transaction.");
  }
  return estimateBaseExecutionFee(provider, transaction);
}

// The router needs two separate transactions. Estimate each immediately before
// its wallet request, after any prerequisite approval has been confirmed.
export async function estimateBaseRouterNativeFee(provider, transaction, routerAddress, kind) {
  const address = value => typeof value === "string" && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value);
  if (!provider || typeof provider.request !== "function" || !address(routerAddress) ||
      !address(transaction?.from) || transaction.value !== "0x0" || typeof transaction.data !== "string") {
    throw new Error("Invalid Base router fee request.");
  }
  const data = transaction.data.toLowerCase();
  const approve = kind === "approve" && transaction.to?.toLowerCase() === BASE_USDC_ADDRESS.toLowerCase() &&
    /^0x095ea7b3[0-9a-f]{128}$/.test(data) && data.slice(10, 74) === routerAddress.slice(2).toLowerCase().padStart(64, "0");
  const pay = kind === "pay" && transaction.to?.toLowerCase() === routerAddress.toLowerCase() && /^0x222ab347[0-9a-f]{64}$/.test(data);
  if (!approve && !pay) throw new Error("Invalid Base router fee request.");
  return estimateBaseExecutionFee(provider, transaction);
}

async function estimateBaseExecutionFee(provider, transaction) {
  const [gasLimitHex, block, priorityFeeHex] = await Promise.all([
    provider.request({ method: "eth_estimateGas", params: [transaction] }),
    provider.request({ method: "eth_getBlockByNumber", params: ["latest", false] }),
    provider.request({ method: "eth_maxPriorityFeePerGas" }),
  ]);
  const gasLimit = parseRpcQuantity(gasLimitHex, "gas estimate");
  const baseFee = parseRpcQuantity(block?.baseFeePerGas, "Base block base fee");
  const priorityFee = parseRpcQuantity(priorityFeeHex, "priority fee", { allowZero: true });
  const dataFeeCall = {
    to: BASE_GAS_PRICE_ORACLE,
    data: encodeUint256Call("0xf1c7a58b", BASE_CHECKOUT_TX_SIZE_UPPER_BOUND),
  };
  const operatorFeeCall = {
    to: BASE_GAS_PRICE_ORACLE,
    data: encodeUint256Call("0x275aedd2", gasLimit),
  };
  const [l1DataFeeHex, operatorFeeHex] = await Promise.all([
    provider.request({ method: "eth_call", params: [dataFeeCall, "latest"] }),
    provider.request({ method: "eth_call", params: [operatorFeeCall, "latest"] }),
  ]);
  const l1DataFeeUpperBound = parseRpcQuantity(l1DataFeeHex, "L1 data fee upper bound", { allowZero: true });
  const operatorFee = parseRpcQuantity(operatorFeeHex, "operator fee", { allowZero: true });
  const l2ExecutionFee = gasLimit * (baseFee + priorityFee);
  return {
    total: (l2ExecutionFee + l1DataFeeUpperBound + operatorFee).toString(),
    l2Execution: l2ExecutionFee.toString(),
    l1DataUpperBound: l1DataFeeUpperBound.toString(),
    operator: operatorFee.toString(),
    transactionSizeUpperBound: BASE_CHECKOUT_TX_SIZE_UPPER_BOUND,
  };
}

export function formatNativeEthFee(feeWei) {
  return formatTokenAmount(feeWei, 18);
}

export async function ensureBaseMainnet(provider) {
  if (!provider || typeof provider.request !== "function") throw new Error("An EVM wallet provider is required.");
  const chainId = await provider.request({ method: "eth_chainId" });
  if (typeof chainId !== "string" || !/^0x[0-9a-fA-F]+$/.test(chainId)) throw new Error("Wallet returned an invalid chain ID.");
  if (BigInt(chainId) === 8453n) return;

  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x2105" }] });
  } catch (error) {
    if (Number(error?.code) !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: "0x2105",
        chainName: "Base Mainnet",
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: ["https://mainnet.base.org"],
        blockExplorerUrls: ["https://base.blockscout.com"],
      }],
    });
  }

  const activeChainId = await provider.request({ method: "eth_chainId" });
  if (typeof activeChainId !== "string" || !/^0x[0-9a-fA-F]+$/.test(activeChainId) || BigInt(activeChainId) !== 8453n) {
    throw new Error("The wallet did not switch to Base Mainnet. No payment was sent.");
  }
}

export async function ensureExactEvmChain(provider, expectedChainId) {
  if (!provider || typeof provider.request !== "function") throw new Error("An EVM wallet provider is required.");
  if (!Number.isSafeInteger(expectedChainId) || expectedChainId <= 0) throw new Error("Invalid expected EVM chain ID.");
  const chainId = await provider.request({ method: "eth_chainId" });
  if (typeof chainId !== "string" || !/^0x[0-9a-fA-F]+$/.test(chainId)) throw new Error("Wallet returned an invalid chain ID.");
  if (BigInt(chainId) !== BigInt(expectedChainId)) throw new Error(`Wrong network. Switch your wallet manually to chain ID ${expectedChainId}; no transaction was sent.`);
  return expectedChainId;
}


export function routerCheckoutCalls(order) {
  const address=v=>typeof v==="string"&&/^0x[0-9a-f]{40}$/i.test(v)&&!/^0x0{40}$/i.test(v);
  if(order?.paymentMethod!=="base-invoice-router"||order.routerState!=="ready"||
    Number(order.chainId)!==8453||order.tokenAddress?.toLowerCase()!==BASE_USDC_ADDRESS.toLowerCase()||
    !address(order.routerAddress)||!address(order.expectedPayer)||!/^0x[0-9a-f]{64}$/i.test(order.orderHash||"")||
    !/^[1-9][0-9]*$/.test(order.amountAtomic||"")||BigInt(order.amountAtomic)>1000000000000n) throw Error("router_not_ready");
  const spender=order.routerAddress.toLowerCase(), amount=BigInt(order.amountAtomic).toString(16).padStart(64,"0");
  const approve={to:BASE_USDC_ADDRESS,data:"0x095ea7b3"+spender.slice(2).padStart(64,"0")+amount};
  const pay={to:spender,data:"0x222ab347"+order.orderHash.slice(2).toLowerCase()};
  for(const [key,expected] of [["approveExact",approve],["pay",pay]]) {
    const supplied=order.routerPayment?.[key];
    if(supplied?.to?.toLowerCase()!==expected.to.toLowerCase()||supplied?.data?.toLowerCase()!==expected.data.toLowerCase()) throw Error("router_instruction_mismatch");
  }
  return {approve,pay,allowance:"0xdd62ed3e"+order.expectedPayer.slice(2).toLowerCase().padStart(64,"0")+spender.slice(2).padStart(64,"0")};
}
