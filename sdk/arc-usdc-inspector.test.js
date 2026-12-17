import test from "node:test";
import assert from "node:assert/strict";
import { ARC_USDC_SYSTEM_EMITTER, ARC_USDC_ERC20, decodeArcUsdcTransfers, assertArcUsdcSystemPayment, inspectArcUsdcReceipt } from "./arc-usdc-inspector.js";

const hash = "0x" + "a".repeat(64), blockHash = "0x" + "b".repeat(64);
const topic = byte => "0x" + "0".repeat(24) + byte.repeat(20);
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const word = n => "0x" + n.toString(16).padStart(64, "0");
const system = { address: ARC_USDC_SYSTEM_EMITTER, topics: [transferTopic, topic("11"), topic("22")],
  data: word(1250000000000000000n), logIndex: "0x1", transactionHash: hash };
const mirror = { ...system, address: ARC_USDC_ERC20, data: word(1250000n), logIndex: "0x2" };

test("commercial Arc payment requires one matching system transfer as well as the ERC-20 mirror", () => {
  const payment = { payer: "0x" + "11".repeat(20), recipient: "0x" + "22".repeat(20), amountAtomic6: 1250000n };
  assert.doesNotThrow(() => assertArcUsdcSystemPayment([system, mirror], hash, payment));
  for (const logs of [[mirror], [{ ...system, data: word(1250000000000000001n) }, mirror],
    [system, { ...system, logIndex: "0x3" }, mirror], [{ ...system, topics: [transferTopic, topic("33"), topic("22")] }, mirror]]) {
    assert.throws(() => assertArcUsdcSystemPayment(logs, hash, payment), /arc_system_payment_mismatch/);
  }
  assert.throws(() => assertArcUsdcSystemPayment([{ ...system, removed: true }, mirror], hash, payment), /arc_invalid/);
});

test("counts the native system stream once, preserving 18 decimals", () => {
  assert.equal(ARC_USDC_SYSTEM_EMITTER.length, 42);
  const transfers = decodeArcUsdcTransfers([system, mirror], hash);
  assert.equal(transfers.length, 1);
  assert.equal(transfers[0].amountUsdc, "1.25");
  assert.equal(transfers[0].amountAtomic18, "1250000000000000000");
  assert.equal(transfers[0].kind, "transfer");
  assert.equal(decodeArcUsdcTransfers([{ ...system, data: word(1n) }], hash)[0].amountUsdc, "0.000000000000000001");
});

test("identifies mint and burn and rejects duplicate or malformed system logs", () => {
  const zero = "0x" + "0".repeat(64);
  assert.equal(decodeArcUsdcTransfers([{ ...system, topics: [transferTopic, zero, topic("22")] }], hash)[0].kind, "mint");
  assert.equal(decodeArcUsdcTransfers([{ ...system, topics: [transferTopic, topic("11"), zero] }], hash)[0].kind, "burn");
  assert.throws(() => decodeArcUsdcTransfers([system, system], hash), /duplicate/);
  for (const bad of [{ ...system, removed: true }, { ...system, transactionHash: blockHash },
    { ...system, data: "0x01" }, { ...system, topics: [transferTopic, "0x01", topic("22")] }]) {
    assert.throws(() => decodeArcUsdcTransfers([bad], hash), /arc_invalid/);
  }
});

function mockRpc({ chain = "0x13b2", receipt = { transactionHash: hash, status: "0x1", blockHash,
  blockNumber: "0x10", logs: [system, mirror] }, canonicalHash = blockHash, finalized = "0x12" } = {}) {
  return async (_url, options) => {
    const { method, params } = JSON.parse(options.body);
    const result = method === "eth_chainId" ? chain : method === "eth_getTransactionReceipt" ? receipt :
      params[0] === "finalized" ? { number: finalized } : { number: "0x10", hash: canonicalHash };
    return { ok: true, json: async () => ({ result }) };
  };
}
const inspect = fetchImpl => inspectArcUsdcReceipt({ rpcUrl: "https://rpc.example", chainId: 5042, transactionHash: hash, fetchImpl });
test("read-only inspection checks chain, canonical block and finality without crediting", async () => {
  const result = await inspect(mockRpc());
  assert.equal(result.state, "observed_finalized");
  assert.equal(result.transfers.length, 1);
  assert.equal(result.credited, false);
  assert.equal((await inspect(mockRpc({ receipt: null }))).state, "not_found");
  assert.equal((await inspect(mockRpc({ canonicalHash: hash }))).state, "canonicality_pending");
  assert.equal((await inspect(mockRpc({ finalized: "0xf" }))).state, "finality_pending");
  await assert.rejects(inspect(mockRpc({ chain: "0x1" })), /chain_mismatch/);
  await assert.rejects(inspect(mockRpc({ receipt: { transactionHash: hash, status: "0x0" } })), /invalid_receipt/);
});
