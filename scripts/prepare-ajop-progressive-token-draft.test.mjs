import test from "node:test";
import assert from "node:assert/strict";
import { prepareTokenDraft } from "./prepare-ajop-progressive-token-draft.mjs";

const deployer = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const artifact = { contracts: { token: { abi: [{ type: "constructor", inputs: [{ type: "address" }, { type: "address" }] }],
  evm: { bytecode: { object: "6000" } } } } };
function transport(disagree = false) {
  const methods = [];
  const fetchImpl = async (url, init) => {
    const { method, params } = JSON.parse(init.body);
    methods.push(method);
    const result = { eth_chainId: "0x2105", eth_blockNumber: "0x10", eth_getBlockByNumber: { baseFeePerGas: "0x10" },
      eth_maxPriorityFeePerGas: "0x2", eth_estimateGas: "0x10000", eth_getBalance: "0x100000000",
      eth_getTransactionCount: disagree && String(url).includes("second") ? "0x2" : "0x1", eth_call: "0x20" }[method];
    assert.notEqual(result, undefined, JSON.stringify({ method, params }));
    return Response.json({ jsonrpc: "2.0", result });
  };
  return { fetchImpl, methods };
}

test("token handoff remains a non-signable draft and uses only read methods", async () => {
  const mock = transport();
  const draft = await prepareTokenDraft({ artifact, deployer, initialRecipient: recipient,
    urls: ["https://first.example", "https://second.example"], fetchImpl: mock.fetchImpl, now: () => 1000 });
  assert.equal(draft.readyForSigning, false);
  assert.equal(draft.authorization, false);
  assert.equal(draft.initialMintLocked, false);
  assert.equal(draft.transaction.chainId, "0x2105");
  assert.equal(draft.transaction.nonce, "0x1");
  assert.equal(draft.expiresAt, "1970-01-01T00:05:01.000Z");
  assert.ok(mock.methods.every(method => !/send|sign/i.test(method)));
});

test("token handoff rejects inconsistent nonces", async () => {
  await assert.rejects(prepareTokenDraft({ artifact, deployer, initialRecipient: recipient,
    urls: ["https://first.example", "https://second.example"], fetchImpl: transport(true).fetchImpl }), /nonce disagreement/);
});
