import test from "node:test";
import assert from "node:assert/strict";
import { encodeAbiParameters, encodeEventTopics, parseAbi, parseAbiParameters } from "viem";
import { reconcileLaunch, reconcileReceipt, validateConfig } from "./ajop-node.mjs";

const addr = n => "0x" + n.toString(16).padStart(40, "0");
const hash = n => "0x" + n.toString(16).padStart(64, "0");
const zero = addr(0), usdc = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const addresses = { coordinator: addr(1), tokenDeployer: addr(2), token: addr(3), teamVault: addr(4),
  sale: addr(5), proceeds: addr(6), budget: addr(7) };
const roles = { operator: addr(8), operatorRecipient: addr(9), teamBeneficiary: addr(10), teamRecipient: addr(11), saleOwner: addr(12) };
const abi = parseAbi([
  "event Purchased(address indexed buyer, uint256 usdcAmount, uint256 ajopAmount)",
  "event Allocated(uint256 received, uint256 permanentlyLocked, uint256 team, uint256 budget)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
  "event Launched(address indexed token, address indexed sale, address budget, address proceeds)"
]);
function log(address, eventName, args, types, values) {
  return { address, topics: encodeEventTopics({ abi, eventName, args }),
    data: types ? encodeAbiParameters(parseAbiParameters(types), values) : "0x" };
}
const receipt = logs => ({ status: "0x1", transactionHash: hash(1), blockHash: hash(2), blockNumber: "0x64", logs });
const config = () => ({ chainId: 8453, startBlock: "100", launchTransactionHash: hash(1), addresses, roles,
  codeHashes: Object.fromEntries(Object.keys(addresses).map(k => [k, hash(3)])),
  governance: { votingSeconds: 604800, executionDelaySeconds: 172800, quorumBps: 100 }, maxBlocksPerPoll: 1000 });
function transfer(asset, from, to, value) { return log(asset, "Transfer", { from, to }, "uint256", [value]); }
function purchase() {
  return receipt([
    transfer(usdc, addr(13), addresses.proceeds, 100000000n),
    transfer(usdc, addresses.proceeds, roles.teamRecipient, 25000000n),
    transfer(usdc, addresses.proceeds, addresses.budget, 25000000n),
    transfer(addresses.token, zero, addr(13), 10000n * 10n**18n),
    log(addresses.sale, "Purchased", { buyer: addr(13) }, "uint256,uint256", [100000000n, 10000n * 10n**18n]),
    log(addresses.proceeds, "Allocated", {}, "uint256,uint256,uint256,uint256", [100000000n, 50000000n, 25000000n, 25000000n])
  ]);
}
test("validates the public deployment configuration", () => {
  assert.equal(validateConfig(config()).chainId, 8453);
  for (const patch of [{ chainId: 1 }, { launchTransactionHash: "" }, { maxBlocksPerPoll: 1001 }, { roles: {} }])
    assert.throws(() => validateConfig({ ...config(), ...patch }));
});
test("reconciles purchase and actual transfers", () => {
  assert.equal(reconcileReceipt(purchase(), addresses, roles.teamRecipient).usdcAtomic, "100000000");
  const missing = purchase(); missing.logs.splice(1, 1);
  assert.throws(() => reconcileReceipt(missing, addresses, roles.teamRecipient), /transfer_mismatch/);
  assert.throws(() => reconcileReceipt(purchase(), addresses, addr(99)), /transfer_mismatch/);
  const failed = purchase(); failed.status = "0x0";
  assert.throws(() => reconcileReceipt(failed, addresses, roles.teamRecipient), /invalid_receipt/);
});
test("verifies initial mint and launch event", () => {
  const share = 42000000000000n * 10n**18n / 20n;
  const r = receipt([
    transfer(addresses.token, zero, roles.operatorRecipient, share),
    transfer(addresses.token, zero, addresses.teamVault, share),
    log(addresses.coordinator, "Launched", { token: addresses.token, sale: addresses.sale },
      "address,address", [addresses.budget, addresses.proceeds])
  ]);
  assert.equal(reconcileLaunch(r, config()).lockedAjopAtomic, share.toString());
  r.logs.shift();
  assert.throws(() => reconcileLaunch(r, config()), /initial_mint_mismatch/);
});
