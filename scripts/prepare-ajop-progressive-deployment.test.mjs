import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, encodeDeployData, getContractAddress } from "viem";
import { compileProgressive, prepareProgressivePlan } from "./prepare-ajop-progressive-deployment.mjs";

const config = { deployer: "0x0000000000000000000000000000000000000001", operatorRecipient: "0x0000000000000000000000000000000000000002",
  teamBeneficiary: "0x0000000000000000000000000000000000000005",
  lpRecipient: "0x0000000000000000000000000000000000000003", saleOwner: "0x0000000000000000000000000000000000000004",
  nonce: "10", ajopPerUsdc: "100", votingSeconds: "604800", executionDelaySeconds: "172800", quorumBps: "100" };

test("progressive plan encodes the deployment and binding sequence without signing", () => {
  const artifact = compileProgressive();
  const plan = prepareProgressivePlan(config, artifact);
  assert.equal(plan.signed, false);
  assert.equal(plan.broadcast, false);
  assert.equal(plan.authorized, false);
  assert.deepEqual(plan.transactions.map(t => t.action), ["deploy:token", "deploy:liquidity", "deploy:budget", "deploy:proceeds", "deploy:sale", "token:bindSale", "liquidity:bind", "proceeds:bindSale"]);
  for (const [i, key] of ["token", "liquidity", "budget", "proceeds", "sale"].entries()) {
    assert.equal(plan.addresses[key], getContractAddress({ from: config.deployer, nonce: 10n + BigInt(i) }));
    assert.equal(plan.transactions[i].transaction.nonce, "0x" + (10 + i).toString(16));
    assert.equal(plan.transactions[i].transaction.value, "0x0");
  }
  assert.equal(plan.transactions[0].transaction.data, encodeDeployData({ abi: artifact.contracts.token.abi,
    bytecode: "0x" + artifact.contracts.token.evm.bytecode.object, args: [config.operatorRecipient, config.teamBeneficiary, config.deployer] }));
  const tokenBind = decodeFunctionData({ abi: artifact.contracts.token.abi, data: plan.transactions[5].transaction.data });
  assert.equal(tokenBind.functionName, "bindSale");
  assert.equal(tokenBind.args[0], plan.addresses.sale);
  const liquidityBind = decodeFunctionData({ abi: artifact.contracts.liquidity.abi, data: plan.transactions[6].transaction.data });
  assert.deepEqual(liquidityBind.args, [plan.addresses.token, plan.addresses.proceeds]);
  assert.equal(decodeFunctionData({ abi: artifact.contracts.proceeds.abi, data: plan.transactions[7].transaction.data }).args[0], plan.addresses.sale);
});

test("planning rejects unsupported liquidity rates and invalid controls", () => {
  for (const change of [{ ajopPerUsdc: "50" }, { nonce: "-1" }, { quorumBps: "10001" },
    { votingSeconds: "31536000" }, { privateKey: "unexpected" }, { saleOwner: "0x0000000000000000000000000000000000000000" }]) {
    assert.throws(() => prepareProgressivePlan({ ...config, ...change }, { contracts: {} }));
  }
});
