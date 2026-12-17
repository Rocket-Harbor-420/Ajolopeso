import test from "node:test";
import assert from "node:assert/strict";
import { encodeTransfer } from "./ajolopeso-pay.js";
import { verifyAjopBaseUsdcPayment, verifyAjopPayment, TRANSFER_TOPIC } from "./merchant-verifier.js";
import { EVM_PRODUCTION_NETWORKS } from "./evm-payment-networks.js";
import { privateKeyToAccount } from "viem/accounts";
import { paymentAuthorizationMessage } from "./payment-authorization.js";

const token = "0x" + "11".repeat(20);
const payer = "0x" + "22".repeat(20);
const recipient = "0x" + "33".repeat(20);
const hash = "0x" + "44".repeat(32);
const word = hex => "0x" + hex.padStart(64, "0");
// Public, deterministic test fixture only. Never fund or use this key outside tests.
const testAccount = privateKeyToAccount("0x" + "11".repeat(32));
const testOrderHash = "0x" + "aa".repeat(32);
const createdAt = "2026-12-16T00:00:00.000Z";
const productionOrder = (id, tokenAddress, amountAtomic) => ({ id, status: "pending", chainId: 8453,
  tokenAddress, recipient, amountAtomic, orderHash: testOrderHash, createdAt, expiresAt: "2026-12-17T00:00:00.000Z", expectedPayer: testAccount.address });
const authorize = (order, transactionHash) => testAccount.signMessage({ message: paymentAuthorizationMessage(order, transactionHash) });

function scenario({ chainId = 421614, rpcChainId = "0x66eee" } = {}) {
  const tx = { hash, from: payer, to: token, value: "0x0", input: encodeTransfer(recipient, 7n) };
  const log = { address: token, topics: [TRANSFER_TOPIC, word(payer.slice(2)), word(recipient.slice(2))], data: word("7") };
  const receipt = { transactionHash: hash, blockNumber: "0x20", status: "0x1", logs: [log] };
  const results = { eth_chainId: rpcChainId, eth_getTransactionByHash: tx, eth_getTransactionReceipt: receipt, eth_blockNumber: "0x21" };
  const claims = new Map();
  const verify = orderId => verifyAjopPayment({
    rpcUrl: "https://rpc.invalid", transactionHash: hash, orderId,
    loadOrder: async id => ({ id, status: "pending", chainId, tokenAddress: token, payer, recipient, amountAtomic: "7" }),
    fetchImpl: async (_, request) => ({ ok: true, json: async () => ({ result: results[JSON.parse(request.body).method] }) }),
    claimTxHash: async ({ transactionHash, orderId }) => {
      if (claims.has(transactionHash)) return false;
      claims.set(transactionHash, orderId);
      return true;
    },
  });
  return { tx, receipt, log, results, claims, verify };
}

for (const [name, change, expected] of [
  ["wrong chain", s => { s.results.eth_chainId = "0x1"; }, /RPC endpoint/],
  ["wrong asset", s => { s.tx.to = payer; }, /different token/],
  ["wrong recipient", s => { s.tx.input = encodeTransfer(payer, 7n); }, /calldata/],
  ["wrong amount", s => { s.tx.input = encodeTransfer(recipient, 6n); }, /calldata/],
  ["failed receipt", s => { s.receipt.status = "0x0"; }, /did not succeed/],
  ["event amount differs from calldata", s => { s.log.data = word("6"); }, /matching ERC-20 Transfer/],
]) {
  test(name, async () => {
    const s = scenario();
    change(s);
    await assert.rejects(s.verify("first"), expected);
    assert.equal(s.claims.size, 0);
  });
}

test("claims only after confirmation and rejects reuse for another order", async () => {
  const s = scenario();
  s.results.eth_blockNumber = "0x20";
  assert.equal((await s.verify("first")).state, "pending");
  assert.equal(s.claims.size, 0);
  s.results.eth_blockNumber = "0x21";
  assert.equal((await s.verify("first")).state, "confirmed");
  await assert.rejects(s.verify("second"), /already been assigned/);
  assert.deepEqual([...s.claims], [[hash, "first"]]);
});

for (const [name, chainId, rpcChainId] of [
  ["X Layer Testnet", 1952, "0x7a0"],
  ["Base Sepolia", 84532, "0x14a34"],
  ["BNB Smart Chain Testnet", 97, "0x61"],
  ["Polygon Amoy", 80002, "0x13882"],
  ["Ethereum Sepolia", 11155111, "0xaa36a7"],
  ["Arc Testnet", 5042002, "0x4cef52"],
]) {
  test(`verifies a correctly matched receipt on ${name}`, async () => {
    const s = scenario({ chainId, rpcChainId });
    const result = await s.verify("testnet-order");
    assert.equal(result.state, "confirmed");
    assert.equal(result.chainId, chainId);
    assert.equal(result.networkName, name);
  });
}

test("refuses mainnet and unknown chain IDs before querying RPC", async () => {
  let calls = 0;
  await assert.rejects(verifyAjopPayment({
    rpcUrl: "https://rpc.invalid",
    orderId: "mainnet-order",
    transactionHash: hash,
    loadOrder: async id => ({ id, status: "pending", chainId: 8453, tokenAddress: token, payer, recipient, amountAtomic: "7" }),
    claimTxHash: async () => true,
    fetchImpl: async () => { calls += 1; return { ok: true, json: async () => ({ result: "0x2105" }) }; },
  }), /not in the enabled EVM payment network allowlist/);
  assert.equal(calls, 0);
});

test("rejects an RPC connected to a different testnet", async () => {
  const s = scenario({ chainId: 1952, rpcChainId: "0x66eee" });
  await assert.rejects(s.verify("wrong-rpc"), /RPC endpoint is not connected to X Layer Testnet/);
  assert.equal(s.claims.size, 0);
});

test("production verifier confirms only the configured Base native USDC transfer", async () => {
  const payer = testAccount.address.toLowerCase();
  const productionToken = EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address;
  const productionHash = "0x" + "55".repeat(32);
  const productionBlockHash = "0x" + "66".repeat(32);
  const amountAtomic = 123456n;
  const tx = { hash: productionHash, blockHash: productionBlockHash, from: payer, to: productionToken, value: "0x0", input: encodeTransfer(recipient, amountAtomic) };
  const receipt = {
    transactionHash: productionHash,
    blockNumber: "0x64",
    blockHash: productionBlockHash,
    status: "0x1",
    logs: [{
      address: productionToken,
      topics: [TRANSFER_TOPIC, word(payer.slice(2)), word(recipient.slice(2))],
      data: word(amountAtomic.toString(16)),
      blockNumber: "0x64",
      blockHash: productionBlockHash,
    }],
  };
  let finalizedNumber = "0x63";
  let secondProviderLatest = "0x66";
  let secondProviderCanonicalHash = productionBlockHash;
  let canonicalTimestamp = `0x${Math.floor(Date.parse(createdAt) / 1000).toString(16)}`;
  const claimed = [];
  const order = productionOrder("base-order", productionToken, amountAtomic.toString());
  const payerAuthorization = await authorize(order, productionHash);
  const verify = (overrides = {}) => verifyAjopBaseUsdcPayment({
    rpcUrl: ["https://base-rpc-a.invalid", "https://base-rpc-b.invalid"],
    transactionHash: productionHash,
    payerAuthorization,
    orderId: "base-order",
    loadOrder: async () => order,
    claimTxHash: async entry => { claimed.push(entry); return true; },
    fetchImpl: async (url, request) => {
      const { method, params } = JSON.parse(request.body);
      let result;
      if (method === "eth_chainId") result = "0x2105";
      else if (method === "eth_getTransactionByHash") result = tx;
      else if (method === "eth_getTransactionReceipt") result = receipt;
      else if (method === "eth_getBlockByNumber" && params[0] === "latest") result = { number: String(url).includes("rpc-b") ? secondProviderLatest : "0x65", hash: "0x" + "77".repeat(32) };
      else if (method === "eth_getBlockByNumber" && params[0] === "finalized") result = { number: finalizedNumber, hash: "0x" + "88".repeat(32) };
      else if (method === "eth_getBlockByNumber" && params[0] === "0x64") result = { number: "0x64", hash: String(url).includes("rpc-b") ? secondProviderCanonicalHash : productionBlockHash, timestamp: canonicalTimestamp };
      else throw new Error(`Unexpected RPC method ${method}`);
      return { ok: true, json: async () => ({ result }) };
    }, ...overrides,
  });
  await assert.rejects(verify({ payerAuthorization: undefined }), /authorization_required/);
  const wrongOrderSignature = await authorize({ ...order, id: "other-order" }, productionHash);
  await assert.rejects(verify({ payerAuthorization: wrongOrderSignature }), /authorization_invalid/);
  const waiting = await verify();
  assert.equal(waiting.state, "pending");
  assert.equal(waiting.finalityStatus, "awaiting_finality");
  assert.equal(claimed.length, 0, "Base receipt must not settle while its block is not finalized");
  finalizedNumber = "0x64";
  const result = await verify();
  assert.equal(result.state, "confirmed");
  assert.equal(result.finalityStatus, "finalized");
  assert.equal(result.networkName, "Base Mainnet");
  assert.equal(result.token.toLowerCase(), productionToken.toLowerCase());
  assert.equal(result.amountAtomic, amountAtomic.toString());
  assert.equal(claimed.length, 1);
  const selfOrder = { ...order, recipient: payer };
  const originalInput = tx.input;
  tx.input = encodeTransfer(payer, amountAtomic);
  await assert.rejects(verify({ loadOrder: async () => selfOrder,
    payerAuthorization: await authorize(selfOrder, productionHash) }), /production_self_payment_not_allowed/);
  tx.input = originalInput;
  assert.equal(claimed.length, 1, "a self-transfer must never settle an order");
  const zeroOrder = { ...order, recipient: `0x${"0".repeat(40)}` };
  await assert.rejects(verify({ loadOrder: async () => zeroOrder }), /production_recipient_zero_address/);
  secondProviderCanonicalHash = "0x" + "99".repeat(32);
  const disagreement = await verify();
  assert.equal(disagreement.state, "pending");
  assert.equal(disagreement.finalityStatus, "rpc_disagreement");
  assert.equal(claimed.length, 1, "provider disagreement must never claim or settle another payment");
  secondProviderCanonicalHash = productionBlockHash;
  canonicalTimestamp = `0x${(Math.floor(Date.parse(createdAt) / 1000) - 1).toString(16)}`;
  await assert.rejects(verify(), /predates the order/);
  canonicalTimestamp = `0x${Math.floor(Date.parse(order.expiresAt) / 1000 + 1).toString(16)}`;
  await assert.rejects(verify(), /after order expiry/);
  assert.equal(claimed.length, 1);
});

test("production verifier keeps a receipt pending when its block hash is no longer canonical", async () => {
  const payer = testAccount.address.toLowerCase();
  const productionToken = EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address;
  const productionHash = "0x" + "55".repeat(32);
  const oldBlockHash = "0x" + "66".repeat(32);
  const tx = { hash: productionHash, blockHash: oldBlockHash, from: payer, to: productionToken, value: "0x0", input: encodeTransfer(recipient, 7n) };
  const receipt = { transactionHash: productionHash, blockNumber: "0x64", blockHash: oldBlockHash, status: "0x1", logs: [{ address: productionToken, topics: [TRANSFER_TOPIC, word(payer.slice(2)), word(recipient.slice(2))], data: word("7") }] };
  let claims = 0;
  const order = productionOrder("reorg-order", productionToken, "7");
  const result = await verifyAjopBaseUsdcPayment({
    rpcUrl: ["https://base-rpc-a.invalid", "https://base-rpc-b.invalid"], transactionHash: productionHash, orderId: "reorg-order",
    payerAuthorization: await authorize(order, productionHash),
    loadOrder: async () => order,
    claimTxHash: async () => { claims += 1; return true; },
    fetchImpl: async (_, request) => {
      const { method, params } = JSON.parse(request.body);
      const block = { number: "0x64", hash: "0x" + "99".repeat(32) };
      const value = method === "eth_chainId" ? "0x2105"
        : method === "eth_getTransactionByHash" ? tx
          : method === "eth_getTransactionReceipt" ? receipt
            : method === "eth_getBlockByNumber" && params[0] === "latest" ? { number: "0x80", hash: "0x" + "aa".repeat(32) }
              : method === "eth_getBlockByNumber" && params[0] === "finalized" ? { number: "0x70", hash: "0x" + "bb".repeat(32) }
                : method === "eth_getBlockByNumber" && params[0] === "0x64" ? block
                  : undefined;
      assert.notEqual(value, undefined);
      return { ok: true, json: async () => ({ result: value }) };
    },
  });
  assert.equal(result.state, "pending");
  assert.equal(result.finalityStatus, "canonicality_pending");
  assert.equal(claims, 0);
});

test("production verifier rejects duplicate RPC origins before querying either endpoint", async () => {
  let calls = 0;
  const productionToken = EVM_PRODUCTION_NETWORKS[8453].tokens.usdc.address;
  await assert.rejects(verifyAjopBaseUsdcPayment({
    rpcUrl: ["https://same-rpc.example/rpc-a", "https://same-rpc.example/rpc-b"],
    transactionHash: hash,
    orderId: "same-rpc-origin-order",
    loadOrder: async id => ({ id, status: "pending", chainId: 8453, tokenAddress: productionToken, recipient, amountAtomic: "7", expiresAt: "2026-12-17T00:00:00Z" }),
    claimTxHash: async () => true,
    fetchImpl: async () => { calls += 1; return { ok: true, json: async () => ({ result: "0x2105" }) }; },
  }), /distinct HTTPS origins/);
  assert.equal(calls, 0);
});

test("production verifier rejects testnet and non-USDC orders before RPC", async () => {
  let calls = 0;
  for (const order of [
    { id: "testnet", status: "pending", chainId: 421614, tokenAddress: token, recipient, amountAtomic: "7" },
    { id: "wrong-token", status: "pending", chainId: 8453, tokenAddress: token, recipient, amountAtomic: "7" },
  ]) {
    await assert.rejects(verifyAjopBaseUsdcPayment({
      rpcUrl: "https://base-rpc.invalid",
      transactionHash: hash,
      orderId: order.id,
      loadOrder: async () => order,
      claimTxHash: async () => true,
      fetchImpl: async () => { calls += 1; return { ok: true, json: async () => ({ result: "0x2105" }) }; },
    }));
  }
  assert.equal(calls, 0);
});
