import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, encodeFunctionResult, keccak256, parseAbi, toFunctionSelector } from "viem";
import { mountAjopSaleCheckout } from "./ajop-sale-element.js";

const abi = parseAbi([
  "function paused() view returns (bool)", "function saleStartsAt() view returns (uint64)",
  "function saleEndsAt() view returns (uint64)", "function treasury() view returns (address)",
  "function quoteTokens(uint256) view returns (uint256)", "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)", "function buyTokens(uint256,uint256) returns (uint256)",
  "function usdt() view returns (address)", "function sale() view returns (address)", "function router() view returns (address)",
  "function getAmountsIn(uint256,address[]) view returns (uint256[])",
  "function buyWithUsdt(uint256,uint256,uint256) returns (uint256)",
]);
const addr = n => "0x" + n.toString(16).padStart(40, "0");
class Element {
  constructor(tag, doc) { this.tag = tag; this.ownerDocument = doc; this.children = []; this.listeners = {}; this.value = ""; }
  append(...nodes) { this.children.push(...nodes); if (this.tag === "select" && !this.value) this.value = nodes[0].value; }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute() {}
  addEventListener(type, fn) { this.listeners[type] = fn; }
  removeEventListener(type) { delete this.listeners[type]; }
  find(tag) { return this.tag === tag ? this : this.children.map(child => child.find(tag)).find(Boolean); }
  async fire(type) { await this.listeners[type]?.({ preventDefault() {} }); }
}

for (const asset of ["USDC", "USDT"]) test(`${asset} checkout reviews, approves and buys in separate user actions`, async () => {
  const doc = { createElement: tag => new Element(tag, doc) };
  const root = doc.createElement("root"), sent = [];
  let allowance = 0n;
  const values = { paused: false, saleStartsAt: 900n, saleEndsAt: 1200n, treasury: addr(6),
    quoteTokens: 1_000_000n, decimals: 6, balanceOf: 5_000_000n, usdt: addr(3), sale: addr(1), router: addr(4),
    getAmountsIn: [1_006_710n, 1_000_000n] };
  const provider = { async request({ method, params }) {
    if (method === "eth_chainId") return "0x2105";
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [addr(5)];
    if (method === "eth_getBlockByNumber") return { number: "0x7b", timestamp: "0x3e8", transactions: [] };
    if (method === "eth_getCode") return "0x6000";
    if (method === "eth_call") {
      const data = params[0].data;
      const fn = abi.find(entry => toFunctionSelector(entry) === data.slice(0, 10));
      assert.ok(fn);
      return encodeFunctionResult({ abi, functionName: fn.name, result: fn.name === "allowance" ? allowance : values[fn.name] });
    }
    if (method === "eth_sendTransaction") {
      const tx = params[0]; sent.push(tx);
      if (tx.data.startsWith("0x095ea7b3")) allowance = decodeFunctionData({ abi, data: tx.data }).args[1];
      return "0x" + sent.length.toString(16).padStart(64, "0");
    }
    if (method === "eth_getTransactionReceipt") return { status: "0x1", blockNumber: "0x7b", logs: [] };
    throw Error("Unexpected RPC method " + method);
  } };
  const entry = n => ({ address: addr(n), runtimeKeccak256: keccak256("0x6000") });
  const dispose = mountAjopSaleCheckout(root, { provider, manifest: {
    chainId: 8453, sale: entry(1), usdtAdapter: entry(2), usdt: addr(3), router: entry(4),
  } });
  const form = root.find("form"), input = root.find("input"); input.value = "100";
  if (asset === "USDT") {
    root.find("select").value = "USDT"; form.children[2].children[0].value = "1.01";
    await form.fire("input");
  }
  await form.fire("submit");
  const next = form.children.at(-1);
  assert.equal(next.disabled, false); assert.equal(sent.length, 0);
  await next.fire("click"); assert.equal(sent.length, 1); assert.equal(sent[0].data.slice(0, 10), "0x095ea7b3");
  await next.fire("click"); assert.equal(sent.length, 2); assert.equal(sent[1].to.toLowerCase(), addr(asset === "USDC" ? 1 : 2));
  assert.equal(decodeFunctionData({ abi, data: sent[1].data }).functionName, asset === "USDC" ? "buyTokens" : "buyWithUsdt");
  assert.match(root.find("p").textContent, /Base Mainnet/);
  dispose(); assert.equal(root.children.length, 0);
});
