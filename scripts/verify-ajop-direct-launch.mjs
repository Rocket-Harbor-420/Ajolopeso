import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, getContractAddress, keccak256 } from "viem";

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const assert = (ok, reason) => { if (!ok) throw Error(reason); };
const hex = n => "0x" + BigInt(n).toString(16);

// Compare every runtime byte except compiler-declared immutable slots. The
// corresponding public roles and parameters are checked separately below.
export function matchRuntime(template, code) {
  const runtime = template.evm.deployedBytecode;
  const expected = Buffer.from(runtime.object, "hex");
  const actual = Buffer.from(code.slice(2), "hex");
  assert(actual.length === expected.length && actual.length > 0, "runtime_length");
  for (const refs of Object.values(runtime.immutableReferences ?? {})) for (const { start, length } of refs) {
    assert(length === 32 && start >= 0 && start + length <= actual.length, "immutable_range");
    actual.fill(0, start, start + length);
  }
  assert(actual.equals(expected), "runtime_mismatch");
}

export async function verifyDirectLaunch(artifact, config, urls, fetchImpl = fetch) {
  assert(urls.length === 2 && new Set(urls.map(u => new URL(u).origin)).size === 2, "rpc_origins");
  for (const url of urls) {
    const u = new URL(url);
    assert(u.protocol === "https:" && !u.username && !u.password && !u.hash, "https_required");
  }
  let id = 0;
  const nextAt = new Map();
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function rpc(url, method, params) {
    const requestId = ++id;
    for (let attempt = 0; attempt < 6; attempt++) {
      await delay(Math.max(0, (nextAt.get(url) ?? 0) - Date.now()));
      const response = await fetchImpl(url, { method: "POST", redirect: "error", cache: "no-store",
        headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }) });
      const body = response.status === 429 ? null : await response.json();
      if (response.status === 429 || /rate limit|request limit|too many requests/i.test(body?.error?.message ?? "")) {
        nextAt.set(url, Date.now() + Math.min(1000 * 2 ** attempt, 8000));
        continue;
      }
      nextAt.set(url, Date.now() + 350);
      assert(response.ok && body.id === requestId && !body.error && Object.hasOwn(body, "result"), "rpc_" + method);
      return body.result;
    }
    throw Error("rpc_rate_limited");
  }
  const results = [];
  for (const url of urls) {
    assert(BigInt(await rpc(url, "eth_chainId", [])) === 8453n, "chain");
    const receipt = await rpc(url, "eth_getTransactionReceipt", [config.transactionHash]);
    const tx = await rpc(url, "eth_getTransactionByHash", [config.transactionHash]);
    assert(receipt?.status === "0x1" && same(receipt.transactionHash, config.transactionHash) &&
      same(tx?.to, config.coordinator) && same(tx?.from, config.operator) &&
      same(tx.blockHash, receipt.blockHash), "launch_receipt");
    const block = receipt.blockNumber;
    const header = await rpc(url, "eth_getBlockByNumber", [block, false]);
    assert(same(header?.hash, receipt.blockHash), "canonical_block");
    const expectedCall = encodeFunctionData({ abi: artifact.contracts.coordinator.abi,
      functionName: "launch", args: [{ ...config.launch, votingSeconds: 604800n, executionDelaySeconds: 172800n, quorumBps: 100 }] });
    assert(same(tx.input, expectedCall), "launch_calldata");
    const events = receipt.logs.filter(l => same(l.address, config.coordinator)).map(l => {
      try { return decodeEventLog({ abi: artifact.contracts.coordinator.abi, data: l.data, topics: l.topics }); }
      catch { return null; }
    }).filter(e => e?.eventName === "Launched");
    assert(events.length === 1, "launch_event");
    const { token, sale, budget, proceeds } = events[0].args;
    const tokenDeployer = getContractAddress({ from: config.coordinator, nonce: 1n });
    const teamVault = getContractAddress({ from: token, nonce: 1n });
    assert(same(token, getContractAddress({ from: tokenDeployer, nonce: 1n })) &&
      same(budget, getContractAddress({ from: config.coordinator, nonce: 2n })) &&
      same(proceeds, getContractAddress({ from: config.coordinator, nonce: 3n })) &&
      same(sale, getContractAddress({ from: config.coordinator, nonce: 4n })), "created_addresses");
    const addresses = { coordinator: config.coordinator, tokenDeployer, token, teamVault, sale, budget, proceeds };
    const codeHashes = {};
    for (const [key, target] of Object.entries(addresses)) {
      const code = await rpc(url, "eth_getCode", [target, block]);
      matchRuntime(artifact.contracts[key], code);
      codeHashes[key] = keccak256(code);
    }
    const read = async (key, name, args = []) => {
      const abi = artifact.contracts[key].abi;
      const data = encodeFunctionData({ abi, functionName: name, args });
      const raw = await rpc(url, "eth_call", [{ to: addresses[key], data }, block]);
      return decodeFunctionResult({ abi, functionName: name, data: raw });
    };
    const checks = [
      ["coordinator","operator",config.operator], ["coordinator","token",token], ["coordinator","sale",sale],
      ["coordinator","budget",budget], ["coordinator","proceeds",proceeds], ["tokenDeployer","coordinator",config.coordinator],
      ["token","binder",config.coordinator], ["token","sale",sale], ["token","teamVault",teamVault],
      ["teamVault","token",token], ["teamVault","beneficiary",config.launch.teamBeneficiary],
      ["teamVault","allocation",2100000000000n * 10n**18n], ["teamVault","finalSupply",42000000000000n * 10n**18n],
      ["token","totalSupply",4200000000000n * 10n**18n],
      ["sale","token",token], ["sale","proceeds",proceeds], ["sale","owner",config.launch.saleOwner],
      ["sale","paused",true], ["sale","ajopPerUsdc",100n],
      ["proceeds","binder",config.coordinator], ["proceeds","sale",sale],
      ["proceeds","teamRecipient",config.launch.teamProceedsRecipient], ["proceeds","budgetVault",budget],
      ["budget","ajop",token], ["budget","ajopPerUsdc",100n], ["budget","votingDuration",604800n],
      ["budget","executionDelay",172800n], ["budget","quorumBps",100]
    ];
    for (const [key, name, expected] of checks) assert(same(await read(key, name), expected), key + "_" + name);
    for (const [holder, amount] of [[config.launch.operatorRecipient,2100000000000n * 10n**18n],[teamVault,2100000000000n * 10n**18n]]) {
      assert(await read("token", "balanceOf", [holder]) === amount, "initial_balance");
    }
    results.push({ chainId: 8453, transactionHash: config.transactionHash, block: BigInt(block).toString(),
      blockHash: receipt.blockHash, addresses, codeHashes, salePausedAtLaunch: true });
  }
  assert(JSON.stringify(results[0]) === JSON.stringify(results[1]), "rpc_disagreement");
  return results[0];
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const artifact = JSON.parse(await readFile(process.argv[2], "utf8"));
  const config = JSON.parse(await readFile(process.argv[3], "utf8"));
  console.log(JSON.stringify(await verifyDirectLaunch(artifact, config,
    ["https://mainnet.base.org", "https://base-rpc.publicnode.com"]), null, 2));
}
