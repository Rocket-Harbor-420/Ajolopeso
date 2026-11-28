import {
  createPublicClient,
  createWalletClient,
  formatEther,
  formatUnits,
  http,
  isAddress,
  parseUnits,
} from "viem";
import { arbitrumSepolia } from "viem/chains";
import { hasMinimumReserveCoverage, impactPercent, meetsDepthThreshold, spotOutput } from "./dex-logic.js";

const RPC_URL = "https://sepolia-rollup.arbitrum.io/rpc";
const FACTORY = "0x248AB79Bbb9bC29bB72f7Cd42F17e054Fc40188e";
const QUOTER = "0x2779a0CC1c3e0E44D2542EC3e79e3864Ae93Ef0B";
const ROUTER = "0x101F443B4d1b059569D643917553c771E1b9663E";
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const CONFIG_KEY = "ajolopeso.wallet.test-dex.v1";
const ERC20_ABI = [
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
];
const FACTORY_ABI = [
  { type: "function", name: "getPool", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }, { type: "uint24" }], outputs: [{ type: "address" }] },
];
const POOL_ABI = [
  { type: "function", name: "token0", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "token1", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "liquidity", stateMutability: "view", inputs: [], outputs: [{ type: "uint128" }] },
  { type: "function", name: "slot0", stateMutability: "view", inputs: [], outputs: [
    { type: "uint160" }, { type: "int24" }, { type: "uint16" }, { type: "uint16" }, { type: "uint16" }, { type: "uint8" }, { type: "bool" },
  ] },
];
const QUOTER_ABI = [
  { type: "function", name: "quoteExactInputSingle", stateMutability: "nonpayable", inputs: [{ name: "params", type: "tuple", components: [
    { name: "tokenIn", type: "address" }, { name: "tokenOut", type: "address" }, { name: "amountIn", type: "uint256" }, { name: "fee", type: "uint24" }, { name: "sqrtPriceLimitX96", type: "uint160" },
  ] }], outputs: [{ type: "uint256" }, { type: "uint160" }, { type: "uint32" }, { type: "uint256" }] },
];
const ROUTER_ABI = [
  { type: "function", name: "exactInputSingle", stateMutability: "payable", inputs: [{ name: "params", type: "tuple", components: [
    { name: "tokenIn", type: "address" }, { name: "tokenOut", type: "address" }, { name: "fee", type: "uint24" }, { name: "recipient", type: "address" }, { name: "amountIn", type: "uint256" }, { name: "amountOutMinimum", type: "uint256" }, { name: "sqrtPriceLimitX96", type: "uint160" },
  ] }], outputs: [{ type: "uint256" }] },
];
const RESERVE_ABI = [
  { type: "function", name: "quoteReserveAssetForMxn", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "totalLiquidityFunding", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "liquidityTreasury", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "reserveAsset", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "coverageBps", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "issuanceEnabled", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] },
];

const $ = (id) => document.getElementById(id);
const client = createPublicClient({ chain: arbitrumSepolia, transport: http(RPC_URL) });
let walletAccount = null;
let config = null;
let poolState = null;
let tokenInfo = null;
let pendingSwap = null;

function status(message, kind = "") {
  $("dex-status").textContent = message;
  $("dex-status").dataset.kind = kind;
}

function poolStatus(message, kind = "") {
  $("dex-pool-status").textContent = message;
  $("dex-pool-status").dataset.kind = kind;
}

function amountText(value, decimals) {
  const formatted = formatUnits(value, decimals);
  return formatted.includes(".") ? formatted.replace(/0+$/, "").replace(/\.$/, "") : formatted;
}

function saveConfig() {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify({
      ajop: $("dex-ajop").value.trim(),
      usdt0: $("dex-usdt0").value.trim(),
      reserve: $("dex-reserve").value.trim(),
      fee: $("dex-fee").value,
    }));
  } catch {}
}

function readAddress(id, label) {
  const raw = $(id).value.trim();
  if (!isAddress(raw)) throw new Error(`${label}: dirección EVM inválida.`);
  return raw;
}

async function getQuote({ tokenIn, tokenOut, amountIn, fee }) {
  const [quotedAmount, sqrtAfter] = await client.readContract({
    address: QUOTER,
    abi: QUOTER_ABI,
    functionName: "quoteExactInputSingle",
    args: [{ tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0n }],
  });
  return { amountOut: quotedAmount, sqrtAfter };
}

async function inspect() {
  if (!walletAccount) throw new Error("Desbloquea primero la cartera de prueba.");
  const ajop = readAddress("dex-ajop", "AJOP");
  const usdt0 = readAddress("dex-usdt0", "mUSDT0");
  const reserve = readAddress("dex-reserve", "Reserva");
  if (ajop.toLowerCase() === usdt0.toLowerCase()) throw new Error("AJOP y mUSDT0 deben ser contratos distintos.");
  const fee = Number($("dex-fee").value);
  if (![500, 3000, 10000].includes(fee)) throw new Error("Comisión de pool no admitida.");
  saveConfig();
  pendingSwap = null;
  $("dex-swap-confirmation").hidden = true;
  $("dex-metrics").hidden = true;
  $("dex-quote-form").hidden = true;
  poolState = null;
  poolStatus("Consultando Arbitrum Sepolia…");

  const [ajopCode, reserveCode] = await Promise.all([
    client.getBytecode({ address: ajop }),
    client.getBytecode({ address: reserve }),
  ]);
  if (!ajopCode || ajopCode === "0x" || !reserveCode || reserveCode === "0x") {
    throw new Error("Falta el contrato AJOP o el de reserva en Arbitrum Sepolia.");
  }
  const [ajopSymbol, ajopDecimals, usdt0Symbol, usdt0Decimals, reserveAsset, treasury, totalFunding, coverage, issuanceEnabled] = await Promise.all([
    client.readContract({ address: ajop, abi: ERC20_ABI, functionName: "symbol" }),
    client.readContract({ address: ajop, abi: ERC20_ABI, functionName: "decimals" }),
    client.readContract({ address: usdt0, abi: ERC20_ABI, functionName: "symbol" }),
    client.readContract({ address: usdt0, abi: ERC20_ABI, functionName: "decimals" }),
    client.readContract({ address: reserve, abi: RESERVE_ABI, functionName: "reserveAsset" }),
    client.readContract({ address: reserve, abi: RESERVE_ABI, functionName: "liquidityTreasury" }),
    client.readContract({ address: reserve, abi: RESERVE_ABI, functionName: "totalLiquidityFunding" }),
    client.readContract({ address: reserve, abi: RESERVE_ABI, functionName: "coverageBps" }),
    client.readContract({ address: reserve, abi: RESERVE_ABI, functionName: "issuanceEnabled" }),
  ]);
  if (reserveAsset.toLowerCase() !== usdt0.toLowerCase()) throw new Error("El activo de reserva no coincide con mUSDT0 configurado.");
  if (Number(ajopDecimals) !== 18 || Number(usdt0Decimals) !== 6) throw new Error("Decimales inesperados: AJOP debe usar 18 y mUSDT0 6.");
  tokenInfo = { ajop, usdt0, reserve, ajopSymbol, usdt0Symbol, ajopDecimals: Number(ajopDecimals), usdt0Decimals: Number(usdt0Decimals), fee, issuanceEnabled };
  const reserveHealthy = hasMinimumReserveCoverage(coverage);

  const [treasuryBalance, pool] = await Promise.all([
    client.readContract({ address: usdt0, abi: ERC20_ABI, functionName: "balanceOf", args: [treasury] }),
    client.readContract({ address: FACTORY, abi: FACTORY_ABI, functionName: "getPool", args: [ajop, usdt0, fee] }),
  ]);
  $("dex-coverage").textContent = coverage === (1n << 256n) - 1n ? "Sin emisión" : `${(Number(coverage) / 100).toFixed(2)}%`;
  $("dex-liquidity-funding").textContent = `${amountText(totalFunding, 6)} mUSDT0 acumulado`;
  $("dex-liquidity-balance").textContent = `${amountText(treasuryBalance, 6)} mUSDT0 en ${treasury.slice(0, 8)}…`;
  $("dex-metrics").hidden = false;

  if (pool.toLowerCase() === ZERO_ADDRESS) {
    $("dex-active-liquidity").textContent = "Sin pool";
    $("dex-launch-impact").textContent = "No disponible";
    $("dex-launch-gate").textContent = "Esperando pool y liquidez";
    poolState = { address: null, fee };
    poolStatus(reserveHealthy
      ? "No existe un pool con esta comisión; aún no hay swaps habilitados."
      : "Reserva por debajo del 120%; swaps cerrados hasta recuperar cobertura.", "error");
    return;
  }

  const [token0, token1, liquidity, slot0] = await Promise.all([
    client.readContract({ address: pool, abi: POOL_ABI, functionName: "token0" }),
    client.readContract({ address: pool, abi: POOL_ABI, functionName: "token1" }),
    client.readContract({ address: pool, abi: POOL_ABI, functionName: "liquidity" }),
    client.readContract({ address: pool, abi: POOL_ABI, functionName: "slot0" }),
  ]);
  const actualTokens = [token0.toLowerCase(), token1.toLowerCase()].sort();
  const expectedTokens = [ajop.toLowerCase(), usdt0.toLowerCase()].sort();
  if (actualTokens[0] !== expectedTokens[0] || actualTokens[1] !== expectedTokens[1]) throw new Error("El factory devolvió un pool con tokens inesperados.");
  if (liquidity === 0n || slot0[0] === 0n) {
    $("dex-active-liquidity").textContent = "Pool sin liquidez inicializada";
    $("dex-launch-impact").textContent = "No disponible";
    $("dex-launch-gate").textContent = "Esperando liquidez";
    $("dex-launch-gate").dataset.kind = "error";
    poolState = { address: pool, token0, token1, liquidity, slot0, fee, launchImpact: null };
    poolStatus(reserveHealthy
      ? "El pool existe, pero no tiene precio y liquidez activos."
      : "Reserva por debajo del 120%; swaps cerrados hasta recuperar cobertura.", "error");
    return;
  }
  const [balanceToken0, balanceToken1] = await Promise.all([
    client.readContract({ address: token0, abi: ERC20_ABI, functionName: "balanceOf", args: [pool] }),
    client.readContract({ address: token1, abi: ERC20_ABI, functionName: "balanceOf", args: [pool] }),
  ]);
  const token0Decimals = token0.toLowerCase() === ajop.toLowerCase() ? 18 : 6;
  const token1Decimals = token1.toLowerCase() === ajop.toLowerCase() ? 18 : 6;
  const poolSpot = slot0[0];
  const usdt0IsToken0 = token0.toLowerCase() === usdt0.toLowerCase();
  const ajopIsToken0 = token0.toLowerCase() === ajop.toLowerCase();
  const spotUsdt0PerAjop = spotOutput(10n ** 18n, poolSpot, ajopIsToken0);
  const spotAjopPerUsdt0 = spotOutput(10n ** 6n, poolSpot, usdt0IsToken0);
  $("dex-pair-price").textContent = `1 ${ajopSymbol} ≈ ${amountText(spotUsdt0PerAjop, 6)} ${usdt0Symbol} · 1 ${usdt0Symbol} ≈ ${amountText(spotAjopPerUsdt0, 18)} ${ajopSymbol}`;
  const amountFor100Mxn = await client.readContract({ address: reserve, abi: RESERVE_ABI, functionName: "quoteReserveAssetForMxn", args: [100n * 10n ** 18n] });
  let launchImpact = null;
  try {
    const launchQuote = await getQuote({ tokenIn: usdt0, tokenOut: ajop, amountIn: amountFor100Mxn, fee });
    const launchSpot = spotOutput(amountFor100Mxn, poolSpot, usdt0IsToken0);
    launchImpact = impactPercent(launchSpot, launchQuote.amountOut);
  } catch {}
  $("dex-active-liquidity").textContent = `${liquidity.toString()} unidades · saldos ${amountText(balanceToken0, token0Decimals)} / ${amountText(balanceToken1, token1Decimals)}`;
  $("dex-launch-impact").textContent = launchImpact === null ? "No disponible" : `${launchImpact.toFixed(3)}%`;
  $("dex-launch-gate").textContent = !reserveHealthy
    ? "Reserva por debajo del mínimo de 120%"
    : meetsDepthThreshold(launchImpact) ? "Cumple umbral de 1%" : "Aún no cumple 1%";
  $("dex-launch-gate").dataset.kind = reserveHealthy && meetsDepthThreshold(launchImpact) ? "success" : "error";
  poolState = { address: pool, token0, token1, liquidity, slot0, fee, launchImpact };
  $("dex-quote-form").hidden = !issuanceEnabled || !reserveHealthy || !meetsDepthThreshold(launchImpact);
  if (!issuanceEnabled) {
    poolStatus(`Pool consultado · emisión y swaps de la app cerrados por gobernanza · ${pool}`, "error");
    return;
  }
  if (!reserveHealthy) {
    poolStatus(`Pool consultado · cobertura de reserva menor a 120% · ${pool}`, "error");
    return;
  }
  if (!meetsDepthThreshold(launchImpact)) {
    poolStatus(`Pool consultado · falta profundidad para el umbral de 1% · ${pool}`, "error");
    return;
  }
  poolStatus(`Pool Uniswap v3 encontrado · ${pool}`, launchImpact === null ? "error" : "success");
}

async function quote(event) {
  event.preventDefault();
  pendingSwap = null;
  $("dex-swap-confirmation").hidden = true;
  if (!walletAccount || !tokenInfo || !poolState?.address) throw new Error("Consulta y valida primero un pool activo.");
  const [amountFor100Mxn, currentSlot0, issuanceEnabled, coverage] = await Promise.all([
    client.readContract({ address: tokenInfo.reserve, abi: RESERVE_ABI, functionName: "quoteReserveAssetForMxn", args: [100n * 10n ** 18n] }),
    client.readContract({ address: poolState.address, abi: POOL_ABI, functionName: "slot0" }),
    client.readContract({ address: tokenInfo.reserve, abi: RESERVE_ABI, functionName: "issuanceEnabled" }),
    client.readContract({ address: tokenInfo.reserve, abi: RESERVE_ABI, functionName: "coverageBps" }),
  ]);
  if (!issuanceEnabled) throw new Error("La emisión y los swaps de la app están pausados por gobernanza.");
  if (!hasMinimumReserveCoverage(coverage)) throw new Error("La cobertura de reserva es menor al 120%; los swaps de la app están cerrados.");
  const depthQuote = await getQuote({ tokenIn: tokenInfo.usdt0, tokenOut: tokenInfo.ajop, amountIn: amountFor100Mxn, fee: tokenInfo.fee });
  const depthSpot = spotOutput(amountFor100Mxn, currentSlot0[0], tokenInfo.usdt0.toLowerCase() === poolState.token0.toLowerCase());
  const currentDepthImpact = impactPercent(depthSpot, depthQuote.amountOut);
  $("dex-launch-impact").textContent = currentDepthImpact === null ? "No disponible" : `${currentDepthImpact.toFixed(3)}%`;
  const depthOpen = meetsDepthThreshold(currentDepthImpact);
  $("dex-launch-gate").textContent = depthOpen ? "Cumple umbral de 1%" : "Aún no cumple 1%";
  $("dex-launch-gate").dataset.kind = depthOpen ? "success" : "error";
  if (!depthOpen) throw new Error("El pool no cumple el umbral de apertura: el impacto estimado para MXN $100 equivalentes debe ser de máximo 1%.");
  poolState.slot0 = currentSlot0;
  poolState.launchImpact = currentDepthImpact;
  const direction = $("dex-direction").value;
  const tokenIn = direction === "usdt0-to-ajop" ? tokenInfo.usdt0 : tokenInfo.ajop;
  const tokenOut = direction === "usdt0-to-ajop" ? tokenInfo.ajop : tokenInfo.usdt0;
  const decimalsIn = direction === "usdt0-to-ajop" ? tokenInfo.usdt0Decimals : tokenInfo.ajopDecimals;
  const decimalsOut = direction === "usdt0-to-ajop" ? tokenInfo.ajopDecimals : tokenInfo.usdt0Decimals;
  const amountIn = parseUnits($("dex-amount").value.trim(), decimalsIn);
  if (amountIn <= 0n) throw new Error("El importe debe ser mayor que cero.");
  const balance = await client.readContract({ address: tokenIn, abi: ERC20_ABI, functionName: "balanceOf", args: [walletAccount.address] });
  if (amountIn > balance) throw new Error(`Saldo insuficiente de ${direction === "usdt0-to-ajop" ? tokenInfo.usdt0Symbol : tokenInfo.ajopSymbol}.`);
  const quoted = await getQuote({ tokenIn, tokenOut, amountIn, fee: tokenInfo.fee });
  if (quoted.amountOut <= 0n) throw new Error("El pool no devolvió una cotización ejecutable.");
  const minOut = quoted.amountOut * 9_900n / 10_000n;
  const minSpotOut = spotOutput(amountIn, poolState.slot0[0], tokenIn.toLowerCase() === poolState.token0.toLowerCase());
  const impact = impactPercent(minSpotOut, quoted.amountOut);
  if (!meetsDepthThreshold(impact)) {
    throw new Error("El impacto estimado supera 1%; los swaps siguen cerrados hasta que el pool tenga profundidad suficiente.");
  }
  const fees = await client.estimateFeesPerGas();
  const maxFeePerGas = fees.maxFeePerGas ?? fees.gasPrice;
  const swapParams = {
    tokenIn,
    tokenOut,
    fee: tokenInfo.fee,
    recipient: walletAccount.address,
    amountIn,
    amountOutMinimum: minOut,
    sqrtPriceLimitX96: 0n,
  };
  const gas = await client.estimateContractGas({ account: walletAccount.address, address: ROUTER, abi: ROUTER_ABI, functionName: "exactInputSingle", args: [swapParams] });
  const gasCost = maxFeePerGas === undefined ? 0n : gas * maxFeePerGas;
  pendingSwap = { tokenIn, tokenOut, amountIn, amountOut: quoted.amountOut, minOut, decimalsIn, decimalsOut, fee: tokenInfo.fee, swapParams };
  $("dex-confirm-in").textContent = `${amountText(amountIn, decimalsIn)} ${direction === "usdt0-to-ajop" ? tokenInfo.usdt0Symbol : tokenInfo.ajopSymbol}`;
  $("dex-confirm-out").textContent = `${amountText(quoted.amountOut, decimalsOut)} ${direction === "usdt0-to-ajop" ? tokenInfo.ajopSymbol : tokenInfo.usdt0Symbol}${impact === null ? "" : ` · impacto ${impact.toFixed(3)}%`}`;
  $("dex-confirm-min").textContent = `${amountText(minOut, decimalsOut)} (mínimo con 1% de tolerancia)`;
  $("dex-confirm-pool").textContent = `${poolState.address} · comisión ${(tokenInfo.fee / 10_000).toFixed(2)}%`;
  $("dex-confirm-gas").textContent = `hasta ${formatEther(gasCost)} ETH de prueba; aprobación puede requerir gas adicional`;
  $("dex-swap-confirmation").hidden = false;
  status("Revisa tokens, importe, cotización y gas. El swap solo se firma al pulsar el botón de confirmación.");
}

async function executeSwap() {
  if (!walletAccount || !pendingSwap) return;
  const button = $("dex-swap-now");
  button.disabled = true;
  const swap = pendingSwap;
  try {
    const writer = createWalletClient({ account: walletAccount, chain: arbitrumSepolia, transport: http(RPC_URL) });
    const [issuanceEnabled, amountFor100Mxn, liveSlot0, coverage] = await Promise.all([
      client.readContract({ address: tokenInfo.reserve, abi: RESERVE_ABI, functionName: "issuanceEnabled" }),
      client.readContract({ address: tokenInfo.reserve, abi: RESERVE_ABI, functionName: "quoteReserveAssetForMxn", args: [100n * 10n ** 18n] }),
      client.readContract({ address: poolState.address, abi: POOL_ABI, functionName: "slot0" }),
      client.readContract({ address: tokenInfo.reserve, abi: RESERVE_ABI, functionName: "coverageBps" }),
    ]);
    if (!issuanceEnabled) throw new Error("La emisión y los swaps de la app están pausados por gobernanza.");
    if (!hasMinimumReserveCoverage(coverage)) throw new Error("La cobertura de reserva cayó por debajo del 120%; cancela el swap.");
    const depthLiveQuote = await getQuote({ tokenIn: tokenInfo.usdt0, tokenOut: tokenInfo.ajop, amountIn: amountFor100Mxn, fee: tokenInfo.fee });
    const depthLiveSpot = spotOutput(amountFor100Mxn, liveSlot0[0], tokenInfo.usdt0.toLowerCase() === poolState.token0.toLowerCase());
    if (!meetsDepthThreshold(impactPercent(depthLiveSpot, depthLiveQuote.amountOut))) {
      throw new Error("El pool dejó de cumplir el umbral de profundidad; vuelve a consultar más tarde.");
    }
    const liveTradeQuote = await getQuote({ tokenIn: swap.tokenIn, tokenOut: swap.tokenOut, amountIn: swap.amountIn, fee: swap.fee });
    if (liveTradeQuote.amountOut < swap.minOut) throw new Error("La cotización cambió más de 1%; vuelve a cotizar antes de firmar.");
    const allowance = await client.readContract({ address: swap.tokenIn, abi: ERC20_ABI, functionName: "allowance", args: [walletAccount.address, ROUTER] });
    if (allowance < swap.amountIn) {
      status("Aprobando solo el importe de este swap…");
      const approvalHash = await writer.writeContract({ address: swap.tokenIn, abi: ERC20_ABI, functionName: "approve", args: [ROUTER, swap.amountIn] });
      const approvalReceipt = await client.waitForTransactionReceipt({ hash: approvalHash });
      if (approvalReceipt.status !== "success") throw new Error("La aprobación exacta se revirtió; no se envió el swap.");
    }
    status("Enviando el swap de prueba…");
    const hash = await writer.writeContract({ address: ROUTER, abi: ROUTER_ABI, functionName: "exactInputSingle", args: [swap.swapParams] });
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("El swap se revirtió en Arbitrum Sepolia.");
    pendingSwap = null;
    $("dex-swap-confirmation").hidden = true;
    status(`Swap de prueba confirmado: ${hash}`, "success");
    await inspect();
  } catch (error) {
    status(error.shortMessage || error.message || "No se pudo confirmar el swap.", "error");
  } finally {
    button.disabled = false;
  }
}

export function initializeDexPanel(account) {
  walletAccount = account;
  if (!config) {
    try {
      config = JSON.parse(localStorage.getItem(CONFIG_KEY) || "null");
      if (config) {
        $("dex-ajop").value = config.ajop || "";
        $("dex-usdt0").value = config.usdt0 || "";
        $("dex-reserve").value = config.reserve || "";
        $("dex-fee").value = config.fee || "3000";
      }
    } catch { config = null; }
  }
}

export function lockDexPanel() {
  walletAccount = null;
  tokenInfo = null;
  poolState = null;
  pendingSwap = null;
  $("dex-swap-confirmation").hidden = true;
  $("dex-quote-form").hidden = true;
  $("dex-metrics").hidden = true;
  poolStatus("Desbloquea la cartera para consultar los contratos.");
  status("");
}

$("dex-inspect").addEventListener("click", async () => {
  const button = $("dex-inspect");
  button.disabled = true;
  try { await inspect(); status(""); }
  catch (error) { poolStatus(error.shortMessage || error.message || "No se pudo consultar el DEX.", "error"); status("Revisa direcciones y red de prueba.", "error"); }
  finally { button.disabled = false; }
});

$("dex-quote-form").addEventListener("submit", async (event) => {
  const button = event.submitter;
  if (button) button.disabled = true;
  try { await quote(event); }
  catch (error) { status(error.shortMessage || error.message || "No se pudo cotizar.", "error"); }
  finally { if (button) button.disabled = false; }
});

$("dex-swap-now").addEventListener("click", executeSwap);
$("dex-cancel-swap").addEventListener("click", () => {
  pendingSwap = null;
  $("dex-swap-confirmation").hidden = true;
  status("Swap cancelado; no se firmó ni transmitió nada.");
});
