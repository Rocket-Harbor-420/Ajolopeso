import test from "node:test";
import assert from "node:assert/strict";
import { ARC_USDC_ADDRESS, BASE_GAS_PRICE_ORACLE, BASE_USDC_ADDRESS, productionCheckoutNetwork, ensureBaseMainnet, ensureExactEvmChain, estimateBaseMainnetNativeFee, estimateBaseRouterNativeFee, estimateEvmNativeFee, formatNativeEthFee } from "./checkout-helpers.js";

test("production checkout only accepts explicit network and token metadata", () => {
  assert.equal(productionCheckoutNetwork(8453).token, BASE_USDC_ADDRESS);
  assert.equal(productionCheckoutNetwork(5042).token, ARC_USDC_ADDRESS);
  assert.equal(productionCheckoutNetwork(5042002), null);
  assert.equal(productionCheckoutNetwork(1), null);
  assert.equal(productionCheckoutNetwork(5042).gasSymbol, "USDC");
});

const transaction = {
  from: "0x1111111111111111111111111111111111111111",
  to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  value: "0x0",
  data: "0xa9059cbb",
};
const baseUsdcTransfer = {
  ...transaction,
  data: `0xa9059cbb${"1".padStart(64, "0")}${"2".padStart(64, "0")}`,
};

test("estimates native fee using the exact checkout transaction and BigInt arithmetic", async () => {
  const calls = [];
  const provider = { request: async (request) => {
    calls.push(request);
    if (request.method === "eth_estimateGas") return "0x186a0";
    if (request.method === "eth_gasPrice") return "0x3b9aca00";
    throw new Error(`Unexpected method ${request.method}`);
  } };

  const fee = await estimateEvmNativeFee(provider, transaction);

  assert.equal(fee, "100000000000000");
  assert.equal(formatNativeEthFee(fee), "0.0001");
  assert.deepEqual(calls, [
    { method: "eth_estimateGas", params: [transaction] },
    { method: "eth_gasPrice" },
  ]);
});

test("rejects malformed transactions and invalid wallet fee data", async () => {
  await assert.rejects(() => estimateEvmNativeFee({}, transaction), /provider/);
  await assert.rejects(() => estimateEvmNativeFee({ request: async () => "0x1" }, { ...transaction, to: "bad" }), /Invalid EVM transaction/);
  await assert.rejects(() => estimateEvmNativeFee({ request: async ({ method }) => method === "eth_estimateGas" ? "0x0" : "0x1" }, transaction), /zero gas/);
  await assert.rejects(() => estimateEvmNativeFee({ request: async ({ method }) => method === "eth_estimateGas" ? "invalid" : "0x1" }, transaction), /invalid gas estimate/);
});

test("estimates Base total with L2 execution, L1 data-fee bound, and operator fee", async () => {
  const calls = [];
  const provider = { request: async (request) => {
    calls.push(request);
    if (request.method === "eth_estimateGas") return "0x186a0";
    if (request.method === "eth_getBlockByNumber") return { baseFeePerGas: "0x3b9aca00" };
    if (request.method === "eth_maxPriorityFeePerGas") return "0x5f5e100";
    if (request.method === "eth_call" && request.params[0].data.startsWith("0xf1c7a58b")) return "0x64";
    if (request.method === "eth_call" && request.params[0].data.startsWith("0x275aedd2")) return "0x5";
    throw new Error(`Unexpected method ${request.method}`);
  } };

  const estimate = await estimateBaseMainnetNativeFee(provider, baseUsdcTransfer);

  assert.deepEqual(estimate, {
    total: "110000000000105",
    l2Execution: "110000000000000",
    l1DataUpperBound: "100",
    operator: "5",
    transactionSizeUpperBound: 512,
  });
  const oracleCalls = calls.filter((call) => call.method === "eth_call");
  assert.equal(oracleCalls.length, 2);
  assert.ok(oracleCalls.every((call) => call.params[0].to === BASE_GAS_PRICE_ORACLE));
  assert.equal(oracleCalls[0].params[0].data, `0xf1c7a58b${"200".padStart(64, "0")}`);
  assert.equal(oracleCalls[1].params[0].data, `0x275aedd2${"186a0".padStart(64, "0")}`);
  await assert.rejects(estimateBaseMainnetNativeFee(provider, { ...baseUsdcTransfer, to: "0x1111111111111111111111111111111111111111" }), /only supports a zero-value native-USDC transfer/);
});

test("Base fee estimate rejects invalid data when a required fee component is unavailable", async () => {
  const provider = { request: async ({ method }) => {
    if (method === "eth_estimateGas") return "0x186a0";
    if (method === "eth_getBlockByNumber") return { baseFeePerGas: "0x3b9aca00" };
    if (method === "eth_maxPriorityFeePerGas") return "0x1";
    if (method === "eth_call") return "0x";
    throw new Error(`Unexpected method ${method}`);
  } };
  await assert.rejects(estimateBaseMainnetNativeFee(provider, baseUsdcTransfer), /invalid L1 data fee upper bound/);
});

test("keeps Base wallets unchanged and verifies a requested network switch", async () => {
  const calls = [];
  const provider = { request: async (request) => {
    calls.push(request);
    if (request.method === "eth_chainId") return calls.filter((call) => call.method === "eth_chainId").length === 1 ? "0x1" : "0x2105";
    if (request.method === "wallet_switchEthereumChain") return null;
    throw new Error(`Unexpected method ${request.method}`);
  } };
  await ensureBaseMainnet(provider);
  assert.deepEqual(calls.map((call) => call.method), ["eth_chainId", "wallet_switchEthereumChain", "eth_chainId"]);
  assert.deepEqual(calls[1].params, [{ chainId: "0x2105" }]);
});

test("adds Base only when the wallet reports an unknown chain, then verifies it", async () => {
  const calls = [];
  let chainId = "0x89";
  const provider = { request: async (request) => {
    calls.push(request);
    if (request.method === "eth_chainId") return chainId;
    if (request.method === "wallet_switchEthereumChain") { const error = new Error("unknown chain"); error.code = 4902; throw error; }
    if (request.method === "wallet_addEthereumChain") { chainId = "0x2105"; return null; }
    throw new Error(`Unexpected method ${request.method}`);
  } };
  await ensureBaseMainnet(provider);
  assert.equal(calls[2].method, "wallet_addEthereumChain");
  assert.deepEqual(calls[2].params[0], {
    chainId: "0x2105",
    chainName: "Base Mainnet",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: ["https://mainnet.base.org"],
    blockExplorerUrls: ["https://base.blockscout.com"],
  });
  assert.equal(calls.at(-1).method, "eth_chainId");
});

test("does not continue when the wallet refuses switching or remains on another chain", async () => {
  const rejected = new Error("user rejected");
  rejected.code = 4001;
  await assert.rejects(() => ensureBaseMainnet({ request: async ({ method }) => method === "eth_chainId" ? "0x1" : Promise.reject(rejected) }), /user rejected/);
  await assert.rejects(() => ensureBaseMainnet({ request: async ({ method }) => method === "eth_chainId" ? "0x1" : null }), /did not switch to Base Mainnet/);
});

test("testnet checkout requires the exact chain and never requests a network switch", async () => {
  const calls = [];
  const provider = { request: async (request) => { calls.push(request); return "0x2105"; } };
  assert.equal(await ensureExactEvmChain(provider, 8453), 8453);
  assert.deepEqual(calls, [{ method: "eth_chainId" }]);
  calls.length = 0;
  await assert.rejects(ensureExactEvmChain(provider, 84532), /Switch your wallet manually.*no transaction was sent/);
  assert.deepEqual(calls, [{ method: "eth_chainId" }], "wrong-network rejection must not attempt a wallet switch");
  await assert.rejects(ensureExactEvmChain(provider, 0), /Invalid expected EVM chain ID/);
});

import { assertPayableOrder, assertCurrentWallet } from "./checkout-helpers.js";

test("payment requires a fresh unchanged unpaused unexpired order", () => {
  const order = { id: "a", chainId: 8453, environment: "production", tokenAddress: "token", recipient: "recipient", amountAtomic: "1", orderHash: "invoice-a", expiresAt: "2026-12-20T00:00:00Z", status: "pending" };
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.doesNotThrow(() => assertPayableOrder(order, { ...order }, now));
  for (const change of [{ paymentsPaused: true }, { status: "expired" }, { submittedTransactionHash: "0x123" }, { recipient: "other" }, { amountAtomic: "2" }, { orderHash: "invoice-b" }, { expiresAt: "invalid" }]) {
    assert.throws(() => assertPayableOrder(order, { ...order, ...change }, now), /order_not_payable/);
  }
  assert.throws(() => assertPayableOrder(order, order, Date.parse(order.expiresAt)), /order_not_payable/);
});

test("rechecks the active wallet and chain without requesting a switch before sending", async () => {
  const payer = "0x" + "11".repeat(20);
  const calls = [];
  const provider = { request: async (request) => {
    calls.push(request.method);
    if (request.method === "eth_chainId") return "0x2105";
    if (request.method === "eth_accounts") return [payer];
    throw Error("Unexpected request");
  } };
  await assertCurrentWallet(provider, 8453, payer);
  assert.deepEqual(calls, ["eth_chainId", "eth_accounts"]);
  await assert.rejects(() => assertCurrentWallet(provider, 1, payer), /Switch your wallet manually/);
  await assert.rejects(() => assertCurrentWallet(provider, 8453, "0x" + "22".repeat(20)), /wallet_wrong_payer/);
});

test("router checkout validates exact approval and invoice calldata", async () => {
  const { routerCheckoutCalls, BASE_USDC_ADDRESS } = await import("./checkout-helpers.js");
  const router="0x"+"33".repeat(20), payer="0x"+"11".repeat(20), id="0x"+"44".repeat(32);
  const approve={to:BASE_USDC_ADDRESS,data:"0x095ea7b3"+router.slice(2).padStart(64,"0")+(10000n).toString(16).padStart(64,"0")};
  const pay={to:router,data:"0x222ab347"+id.slice(2)};
  const order={paymentMethod:"base-invoice-router",routerState:"ready",chainId:8453,tokenAddress:BASE_USDC_ADDRESS,
    routerAddress:router,expectedPayer:payer,orderHash:id,amountAtomic:"10000",routerPayment:{approveExact:approve,pay}};
  assert.equal(routerCheckoutCalls(order).pay.data,pay.data);
  assert.throws(()=>routerCheckoutCalls({...order,routerState:"paused"}));
  assert.throws(()=>routerCheckoutCalls({...order,routerPayment:{approveExact:{...approve,data:"0x00"},pay}}));
});

test("router approval and payment each estimate their exact transaction and network fees", async () => {
  const router="0x"+"33".repeat(20), from="0x"+"11".repeat(20);
  const approve={from,to:BASE_USDC_ADDRESS,value:"0x0",data:"0x095ea7b3"+router.slice(2).padStart(64,"0")+"1".padStart(64,"0")};
  const pay={from,to:router,value:"0x0",data:"0x222ab347"+"44".repeat(32)};
  const calls=[];
  const provider={request:async request=>{
    calls.push(request);
    if(request.method==="eth_estimateGas") return "0x10";
    if(request.method==="eth_getBlockByNumber") return {baseFeePerGas:"0x2"};
    if(request.method==="eth_maxPriorityFeePerGas") return "0x1";
    if(request.method==="eth_call") return "0x1";
    throw Error("Unexpected method");
  }};
  for(const [tx,kind] of [[approve,"approve"],[pay,"pay"]]) {
    calls.length=0;
    const fee=await estimateBaseRouterNativeFee(provider,tx,router,kind);
    assert.equal(fee.total,"50");
    assert.deepEqual(calls.find(c=>c.method==="eth_estimateGas").params,[tx]);
    assert.ok(calls.every(c=>!c.method.includes("send")));
  }
  calls.length=0;
  await assert.rejects(estimateBaseRouterNativeFee(provider,{...approve,data:approve.data.replace(router.slice(2),"55".repeat(20))},router,"approve"),/Invalid Base router/);
  await assert.rejects(estimateBaseRouterNativeFee(provider,{...pay,to:from},router,"pay"),/Invalid Base router/);
  await assert.rejects(estimateBaseRouterNativeFee(provider,{...pay,value:"0x1"},router,"pay"),/Invalid Base router/);
  assert.equal(calls.length,0);
});
