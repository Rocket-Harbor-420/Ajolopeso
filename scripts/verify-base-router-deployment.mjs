import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keccak256 } from "viem";

const hex32=v=>typeof v==="string"&&/^0x[0-9a-f]{64}$/i.test(v);
const addr=v=>typeof v==="string"&&/^0x[0-9a-f]{40}$/i.test(v);
const qty=v=>{if(typeof v!=="string"||!/^0x[0-9a-f]+$/i.test(v))throw Error("Invalid quantity.");return BigInt(v);};
const lower=v=>typeof v==="string"?v.toLowerCase():"";
const decodeAddress=v=>{if(!hex32(v)||!/^0x0{24}/i.test(v))throw Error("Invalid ABI address.");return "0x"+v.slice(-40).toLowerCase();};

export async function verifyRouterDeployment(evidence,txHash,urls,fetchImpl=fetch) {
  if (!hex32(txHash)||evidence?.kind!=="read-only-deployment-verification"||
      evidence.authorization!==false||evidence.broadcast!==false||
      ![evidence.predictedAddress,evidence.deployer,evidence.treasury,evidence.invoiceManager].every(addr)||
      !hex32(evidence.constructorDataKeccak)||!/^[0-9a-f]{64}$/i.test(evidence.providers?.[0]?.runtimeSha256||"")||
      evidence.providers?.length!==2||evidence.providers[0].runtimeSha256!==evidence.providers[1].runtimeSha256||
      !Array.isArray(urls)||urls.length!==2||urls.some(u=>new URL(u).protocol!=="https:")||
      new Set(urls.map(u=>new URL(u).origin)).size!==2)throw Error("Invalid verification input.");
  const results=await Promise.all(urls.map(async url=>{
    async function rpc(method,params) {
      try {
        const r=await fetchImpl(url,{method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),redirect:"error",signal:AbortSignal.timeout(12000)});
        const j=await r.json(); if(!r.ok||j.error||j.id!==1||!Object.hasOwn(j,"result"))throw Error();
        return j.result;
      } catch {throw Error(`Read-only RPC failed: ${method}.`);}
    }
    const [chain,tx,receipt,finalized]=await Promise.all([
      rpc("eth_chainId",[]),rpc("eth_getTransactionByHash",[txHash]),
      rpc("eth_getTransactionReceipt",[txHash]),rpc("eth_getBlockByNumber",["finalized",false])]);
    if(qty(chain)!==8453n||!tx||!receipt||lower(tx.hash)!==lower(txHash)||lower(receipt.transactionHash)!==lower(txHash)||
      tx.to!==null||qty(tx.value)!==0n||lower(tx.from)!==lower(evidence.deployer)||
      lower(receipt.contractAddress)!==lower(evidence.predictedAddress)||receipt.status!=="0x1"||
      !hex32(receipt.blockHash)||lower(tx.blockHash)!==lower(receipt.blockHash)||
      keccak256(tx.input)!==evidence.constructorDataKeccak)throw Error("Deployment does not match verified draft.");
    const block=receipt.blockNumber;
    if(qty(finalized?.number)<qty(block))throw Error("Deployment is not finalized.");
    const [canonical,code,treasury,manager,paused]=await Promise.all([
      rpc("eth_getBlockByNumber",[block,false]),rpc("eth_getCode",[evidence.predictedAddress,block]),
      ...["0x61d027b3","0x3d8cad90","0x5c975abb"].map(data=>rpc("eth_call",[{to:evidence.predictedAddress,data},block]))]);
    const hash=typeof code==="string"&&/^0x(?:[0-9a-f]{2})+$/i.test(code)
      ?createHash("sha256").update(Buffer.from(code.slice(2),"hex")).digest("hex"):"";
    if(lower(canonical?.hash)!==lower(receipt.blockHash)||hash!==evidence.providers[0].runtimeSha256||
      decodeAddress(treasury)!==lower(evidence.treasury)||decodeAddress(manager)!==lower(evidence.invoiceManager)||
      !hex32(paused)||qty(paused)!==1n)throw Error("Runtime, roles, canonical block or initial pause differs.");
    return {origin:new URL(url).origin,blockNumber:qty(block).toString(),blockHash:receipt.blockHash,runtimeSha256:hash,
      treasury:decodeAddress(treasury),invoiceManager:decodeAddress(manager),pausedAtDeploymentBlock:true};
  }));
  if(results[0].blockHash!==results[1].blockHash||results[0].blockNumber!==results[1].blockNumber)throw Error("Providers disagree.");
  return {kind:"read-only-deployment-verification",verifiedAt:new Date().toISOString(),chainId:8453,
    transactionHash:txHash,contractAddress:evidence.predictedAddress,providers:results};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [file,hash]=process.argv.slice(2);
  if(!file||!hash)throw Error("Provide verification evidence path and deployment transaction hash.");
  const evidence=JSON.parse(await readFile(file,"utf8"));
  console.log(JSON.stringify(await verifyRouterDeployment(evidence,hash,[
    process.env.BASE_MAINNET_RPC_URL,process.env.BASE_MAINNET_RPC_FALLBACK_URL]),null,2));
}
