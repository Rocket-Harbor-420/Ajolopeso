import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeDeployData, getContractAddress, keccak256 } from "viem";

const allowed = new Set(["eth_chainId","eth_getTransactionCount","eth_getCode","eth_getBalance","eth_call","eth_estimateGas"]);
const address = v => typeof v === "string" && /^0x[0-9a-f]{40}$/i.test(v) && !/^0x0{40}$/i.test(v);
const quantity = v => {
  if (typeof v !== "string" || !/^0x[0-9a-f]+$/i.test(v)) throw Error("Invalid RPC quantity.");
  return BigInt(v);
};

// This router has exactly one immutable, the treasury. Reject a changed layout
// instead of treating an unknown immutable as a treasury address.
export function expectedRouterRuntime(artifact, treasury) {
  const deployed = artifact?.evm?.deployedBytecode;
  if (!address(treasury) || !/^(?:[0-9a-f]{2})+$/i.test(deployed?.object ?? "")) {
    throw Error("Invalid router runtime artifact or treasury.");
  }
  const refs = Object.values(deployed.immutableReferences ?? {});
  if (refs.length !== 1 || !Array.isArray(refs[0]) || refs[0].length === 0) {
    throw Error("Unexpected router immutable layout.");
  }
  const runtime = Buffer.from(deployed.object, "hex");
  const value = Buffer.from(treasury.slice(2).toLowerCase().padStart(64, "0"), "hex");
  const used = new Set();
  for (const { start, length } of refs[0]) {
    if (!Number.isSafeInteger(start) || start < 0 || length !== 32 || start + length > runtime.length ||
        runtime.subarray(start, start + length).some(byte => byte !== 0) ||
        Array.from({ length }, (_, i) => start + i).some(i => used.has(i))) {
      throw Error("Invalid router immutable reference.");
    }
    for (let i = start; i < start + length; i++) used.add(i);
    value.copy(runtime, start);
  }
  return `0x${runtime.toString("hex")}`;
}
export function validateDraft(draft, artifact, now = Date.now()) {
  const q=draft?.quote, tx=draft?.transaction;
  if (!q || !tx || draft.authorization !== false || draft.broadcast !== false ||
      q.chainId !== 8453 || tx.chainId !== 8453 || tx.type !== "eip1559" || tx.value !== "0x0" ||
      Object.keys(tx).some(k=>!["type","chainId","from","nonce","gas","maxFeePerGas","maxPriorityFeePerGas","value","data"].includes(k)) ||
      ![q.deployer,q.treasury,q.invoiceManager,tx.from].every(address) ||
      q.deployer.toLowerCase() !== tx.from.toLowerCase() ||
      !Number.isFinite(Date.parse(q.expiresAt)) || Date.parse(q.expiresAt) <= now ||
      !Number.isSafeInteger(tx.nonce) || tx.nonce < 0) throw Error("Invalid or expired draft.");
  const total=BigInt(q.gasLimitWithBuffer)*BigInt(q.maxFeePerGasWei)+BigInt(q.l1FeeUpperBoundWei)+BigInt(q.operatorFeeWei);
  if (total !== BigInt(q.maxTotalFeeWei) || BigInt(q.priorityFeePerGasWei)>BigInt(q.maxFeePerGasWei)) throw Error("Invalid fee bound.");
  const data=encodeDeployData({abi:artifact.abi,bytecode:`0x${artifact.evm.bytecode.object}`,args:[q.treasury,q.invoiceManager]});
  if (tx.data !== data || keccak256(data) !== q.constructorDataKeccak ||
      quantity(tx.gas) !== BigInt(q.gasLimitWithBuffer) ||
      quantity(tx.maxFeePerGas) !== BigInt(q.maxFeePerGasWei) ||
      quantity(tx.maxPriorityFeePerGas) !== BigInt(q.priorityFeePerGasWei)) throw Error("Draft data or fee fields differ.");
  const predicted=getContractAddress({from:tx.from,nonce:BigInt(tx.nonce)});
  if (predicted.toLowerCase() !== draft.predictedAddress?.toLowerCase()) throw Error("Predicted address differs.");
  return {data,predicted};
}
export async function verifyDraftOnProviders(draft, artifact, urls, fetchImpl=fetch) {
  const {data,predicted}=validateDraft(draft,artifact);
  const expectedRuntime = expectedRouterRuntime(artifact, draft.quote.treasury);
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(u=>new URL(u).protocol !== "https:") ||
      new Set(urls.map(u=>new URL(u).origin)).size !== 2) throw Error("Two independent HTTPS origins required.");
  const q=draft.quote, tx=draft.transaction, block=`0x${BigInt(q.blockNumber).toString(16)}`;
  const results=await Promise.all(urls.map(async url=>{
    async function rpc(method,params) {
      if (!allowed.has(method)) throw Error("Non-read-only RPC prohibited.");
      try {
        const r=await fetchImpl(url,{method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),redirect:"error",signal:AbortSignal.timeout(12000)});
        const j=await r.json();
        if (!r.ok || j.error || j.id!==1 || !Object.hasOwn(j,"result")) throw Error();
        return j.result;
      } catch { throw Error(`Read-only RPC failed: ${method}.`); }
    }
    const [chain,nonce,pending,code,balance,runtime,gas]=await Promise.all([
      rpc("eth_chainId",[]),rpc("eth_getTransactionCount",[tx.from,block]),
      rpc("eth_getTransactionCount",[tx.from,"pending"]),rpc("eth_getCode",[predicted,block]),
      rpc("eth_getBalance",[tx.from,block]),rpc("eth_call",[{from:tx.from,data,value:"0x0"},block]),
      rpc("eth_estimateGas",[{from:tx.from,data,value:"0x0"},block])
    ]);
    if (quantity(chain)!==8453n || quantity(nonce)!==BigInt(tx.nonce) || quantity(pending)!==BigInt(tx.nonce) ||
        code!=="0x" || quantity(balance)<BigInt(q.maxTotalFeeWei) || quantity(gas)>quantity(tx.gas) ||
        typeof runtime!=="string" || runtime.toLowerCase() !== expectedRuntime) throw Error("Provider state or runtime does not match draft.");
    return {origin:new URL(url).origin,chainId:8453,nonce:tx.nonce,balanceWei:quantity(balance).toString(),
      estimatedGas:quantity(gas).toString(),runtimeBytes:(runtime.length-2)/2,
      runtimeSha256:createHash("sha256").update(Buffer.from(runtime.slice(2),"hex")).digest("hex")};
  }));
  if (results[0].runtimeSha256!==results[1].runtimeSha256) throw Error("Providers disagree on runtime.");
  return {kind:"read-only-deployment-verification",verifiedAt:new Date().toISOString(),expiresAt:q.expiresAt,
    blockNumber:q.blockNumber,predictedAddress:predicted,constructorDataKeccak:q.constructorDataKeccak,
    deployer:q.deployer,treasury:q.treasury,invoiceManager:q.invoiceManager,maxTotalFeeEth:q.maxTotalFeeEth,
    authorization:false,broadcast:false,providers:results};
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const file=process.argv[2];
  if (!file || !process.env.BASE_MAINNET_RPC_URL || !process.env.BASE_MAINNET_RPC_FALLBACK_URL) {
    throw Error("Provide draft path and two Base RPC environment variables.");
  }
  const draft=JSON.parse(await readFile(file,"utf8"));
  const artifact=JSON.parse(await readFile("out-solcjs/BaseUsdcInvoiceRouter.json","utf8"));
  const { verifyRouterArtifact } = await import("./prepare-base-router-handoff.mjs");
  const source = await readFile("src/payments/BaseUsdcInvoiceRouter.sol");
  verifyRouterArtifact(source, artifact);
  console.log(JSON.stringify(await verifyDraftOnProviders(draft,artifact,[
    process.env.BASE_MAINNET_RPC_URL,process.env.BASE_MAINNET_RPC_FALLBACK_URL]),null,2));
}
