import test from "node:test";
import assert from "node:assert/strict";
import { parseArgs, parseUnits, verifyPayment } from "./verify-evm-payment.mjs";

const hash = `0x${"a".repeat(64)}`;
const recipient = "0x1111111111111111111111111111111111111111";
const token = "0x2222222222222222222222222222222222222222";
const sender = "0x3333333333333333333333333333333333333333";
const blockHash = `0x${"b".repeat(64)}`;
const addressTopic = (address) => `0x${"0".repeat(24)}${address.slice(2).toLowerCase()}`;
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const qty = (n) => `0x${BigInt(n).toString(16)}`;

function mockRpc({ chainId = 42161, tx = {}, receipt = {}, latest = 105n, canonical = blockHash,
  decimalsResult = `0x${(6n).toString(16).padStart(64, "0")}` } = {}) {
  const calls = [];
  const transaction = { hash, from: sender, to: recipient, value: qty(25n), ...tx };
  const txReceipt = { transactionHash: hash, status: "0x1", blockNumber: "0x64", blockHash, logs: [], ...receipt };
  txReceipt.logs = txReceipt.logs.map(log => ({ transactionHash: hash, blockHash, ...log }));
  const fetchImpl = async (_url, options) => {
    const request = JSON.parse(options.body);
    calls.push(request.method);
    const result = {
      eth_chainId: qty(chainId),
      eth_getTransactionByHash: transaction,
      eth_getTransactionReceipt: txReceipt,
      eth_blockNumber: qty(latest),
      eth_getBlockByNumber: { hash: canonical },
      eth_call: decimalsResult,
    }[request.method];
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: request.id, result }) };
  };
  return { fetchImpl, calls };
}

const nativeConfig = (changes = {}) => ({ rpcUrl: "https://rpc.example", txHash: hash, chainId: 42161,
  recipient, amount: "0.000000000000000025", expectedAmount: 25n, asset: "native", tokenAddress: null,
  tokenDecimals: 18, confirmations: 2, ...changes });

test("parses decimal amounts exactly without floating point", () => {
  assert.equal(parseUnits("1.000001", 6), 1000001n);
  assert.equal(parseUnits("0.000000000000000001", 18), 1n);
  assert.throws(() => parseUnits("1.0000001", 6), /decimal places/);
  assert.throws(() => parseUnits("1e-6", 18), /decimal string/);
});

test("rejects token decimals that disagree with the receipt-block contract", async () => {
  const cfg = nativeConfig({ asset: "token", tokenAddress: token, tokenDecimals: 18, amount: "1", expectedAmount: 10n ** 18n });
  const mismatch = await verifyPayment(cfg, mockRpc().fetchImpl);
  assert.equal(mismatch.code, "token_decimals_mismatch");
  assert.equal(mismatch.actualDecimals, "6");
  const unavailable = await verifyPayment(cfg, mockRpc({ decimalsResult: "0x" }).fetchImpl);
  assert.equal(unavailable.code, "token_decimals_unavailable");
});

test("does not accept ERC-721 shaped Transfer events as ERC-20 payments", async () => {
  const cfg = nativeConfig({ asset: "token", tokenAddress: token, tokenDecimals: 6, amount: "1", expectedAmount: 1000000n });
  const log = { address: token, topics: [transferTopic, addressTopic(sender), addressTopic(recipient), addressTopic(sender)],
    data: `0x${(1000000n).toString(16).padStart(64, "0")}` };
  assert.equal((await verifyPayment(cfg, mockRpc({ receipt: { logs: [log] } }).fetchImpl)).code, "token_transfer_not_found");
});

test("CLI arguments require exact native and token fields", () => {
  const native = parseArgs(["--rpc", "https://rpc.example", "--tx", hash, "--chain-id", "42161", "--recipient", recipient, "--amount", "1"]);
  assert.equal(native.asset, "native");
  assert.equal(native.expectedAmount, 10n ** 18n);
  const erc20 = parseArgs(["--rpc", "https://rpc.example", "--tx", hash, "--chain-id", "1", "--recipient", recipient,
    "--amount", "2.50", "--asset", "token", "--token", token, "--decimals", "6"]);
  assert.equal(erc20.expectedAmount, 2500000n);
  assert.throws(() => parseArgs(["--tx", hash]), /Missing --rpc/);
  assert.throws(() => parseArgs(["--rpc", "https://rpc.example", "--tx", hash, "--chain-id", "42161", "--recipient", recipient, "--amount", "0"]), /greater than zero/);
});

test("verifies a successful native transfer after requested confirmations", async () => {
  const mock = mockRpc({ latest: 101n });
  const result = await verifyPayment(nativeConfig(), mock.fetchImpl);
  assert.equal(result.status, "verified");
  assert.equal(result.seenConfirmations, 2);
  assert.deepEqual(mock.calls, ["eth_chainId", "eth_getTransactionByHash", "eth_getTransactionReceipt", "eth_blockNumber", "eth_getBlockByNumber"]);
  assert.equal(mock.calls.some((m) => /send|sign|personal|wallet/i.test(m)), false);
});

test("rejects noncanonical receipts and native self-transfers", async () => {
  assert.equal((await verifyPayment(nativeConfig(), mockRpc({ canonical: `0x${"c".repeat(64)}` }).fetchImpl)).code, "block_not_canonical");
  assert.equal((await verifyPayment(nativeConfig(), mockRpc({ tx: { from: recipient } }).fetchImpl)).code, "invalid_or_self_sender");
  await assert.rejects(verifyPayment(nativeConfig(), mockRpc({ tx: { hash: `0x${"c".repeat(64)}` } }).fetchImpl), /transaction hash/);
});

test("does not count mint, self-transfer, removed or unrelated token logs", async () => {
  const cfg = nativeConfig({ asset: "token", tokenAddress: token, tokenDecimals: 6, amount: "1", expectedAmount: 1000000n });
  const base = { address: token, topics: [transferTopic, addressTopic(sender), addressTopic(recipient)], data: `0x${(1000000n).toString(16).padStart(64, "0")}` };
  for (const log of [
    { ...base, topics: [transferTopic, addressTopic(`0x${"0".repeat(40)}`), addressTopic(recipient)] },
    { ...base, topics: [transferTopic, addressTopic(recipient), addressTopic(recipient)] },
    { ...base, removed: true }, { ...base, transactionHash: `0x${"c".repeat(64)}` },
    { ...base, topics: [transferTopic, `0x${"f".repeat(24)}${sender.slice(2)}`, addressTopic(recipient)] },
  ]) {
    assert.equal((await verifyPayment(cfg, mockRpc({ receipt: { logs: [log] } }).fetchImpl)).code, "token_transfer_not_found");
  }
});

test("rejects wrong chain, wrong recipient, underpayment and failed receipt", async () => {
  assert.equal((await verifyPayment(nativeConfig(), mockRpc({ chainId: 1 }).fetchImpl)).code, "chain_id_mismatch");
  assert.equal((await verifyPayment(nativeConfig(), mockRpc({ tx: { to: token } }).fetchImpl)).code, "recipient_mismatch");
  assert.equal((await verifyPayment(nativeConfig(), mockRpc({ tx: { value: qty(24n) } }).fetchImpl)).code, "underpaid");
  assert.equal((await verifyPayment(nativeConfig(), mockRpc({ receipt: { status: "0x0" } }).fetchImpl)).code, "transaction_failed");
});

test("reports missing receipt and insufficient confirmations as pending", async () => {
  const noReceipt = mockRpc({ receipt: null });
  noReceipt.fetchImpl = async (_url, options) => {
    const req = JSON.parse(options.body);
    const result = req.method === "eth_chainId" ? "0xa4b1" : req.method === "eth_getTransactionByHash" ? { hash } : null;
    return { ok: true, status: 200, json: async () => ({ result }) };
  };
  assert.equal((await verifyPayment(nativeConfig(), noReceipt.fetchImpl)).code, "receipt_pending");
  assert.equal((await verifyPayment(nativeConfig({ confirmations: 3 }), mockRpc({ latest: 100n }).fetchImpl)).code, "confirmations_pending");
});

test("aggregates matching ERC-20 Transfer logs and checks exact token, recipient and amount", async () => {
  const recipientLog = (amount) => ({ address: token, topics: [transferTopic, addressTopic(sender), addressTopic(recipient)], data: `0x${BigInt(amount).toString(16).padStart(64, "0")}` });
  const cfg = nativeConfig({ asset: "token", tokenAddress: token, tokenDecimals: 6, amount: "1.25", expectedAmount: 1250000n });
  const result = await verifyPayment(cfg, mockRpc({ tx: { to: token, value: "0x0" }, receipt: { logs: [recipientLog(750000n), recipientLog(500000n)] } }).fetchImpl);
  assert.equal(result.status, "verified");
  assert.equal(result.transferCount, 2);
  assert.equal(result.receivedAmount, "1.25");
  const wrongTokenLog = { ...recipientLog(1250000n), address: "0x4444444444444444444444444444444444444444" };
  const missing = await verifyPayment(cfg, mockRpc({ receipt: { logs: [wrongTokenLog] } }).fetchImpl);
  assert.equal(missing.code, "token_transfer_not_found");
});
