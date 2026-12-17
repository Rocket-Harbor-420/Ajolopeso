import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { keccak256 } from "viem";
import { verifyRouterDeployment } from "./verify-base-router-deployment.mjs";

const owner="0x"+"11".repeat(20), router="0x"+"22".repeat(20), hash="0x"+"33".repeat(32), block="0x"+"44".repeat(32);
const word=v=>"0x"+v.slice(2).padStart(64,"0");
const runtime="0x6001", input="0x6000";
const sha=createHash("sha256").update(Buffer.from(runtime.slice(2),"hex")).digest("hex");
const evidence={kind:"read-only-deployment-verification",authorization:false,broadcast:false,predictedAddress:router,
  deployer:owner,treasury:owner,invoiceManager:owner,constructorDataKeccak:keccak256(input),
  providers:[{runtimeSha256:sha},{runtimeSha256:sha}]};
function transport(bad=false) {
  return async (url,options)=>{
    const {method,params}=JSON.parse(options.body);
    const results={eth_chainId:"0x2105",
      eth_getTransactionByHash:{hash,from:owner,to:null,value:"0x0",input,blockHash:block},
      eth_getTransactionReceipt:{transactionHash:hash,contractAddress:router,status:"0x1",blockHash:block,blockNumber:"0x10"},
      eth_getBlockByNumber:{number:"0x20",hash:block},eth_getCode:bad&&url.includes("second")?"0x6002":runtime};
    const result=method==="eth_call"?(params[0].data==="0x5c975abb"?word("0x01"):word(owner)):results[method];
    assert.notEqual(result,undefined);
    return Response.json({jsonrpc:"2.0",id:1,result});
  };
}
test("verifies finalized deployment, runtime, roles and initial pause on both providers",async()=>{
  const result=await verifyRouterDeployment(evidence,hash,["https://first.example","https://second.example"],transport());
  assert.equal(result.contractAddress,router); assert.equal(result.providers[0].runtimeSha256,sha);
});
test("rejects mismatched bytecode and duplicate RPC origins",async()=>{
  await assert.rejects(verifyRouterDeployment(evidence,hash,["https://first.example","https://second.example"],transport(true)),/differs/);
  await assert.rejects(verifyRouterDeployment(evidence,hash,["https://first.example","https://first.example/a"],transport()),/Invalid/);
});
