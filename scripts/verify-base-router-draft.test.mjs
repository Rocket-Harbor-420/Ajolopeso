import assert from "node:assert/strict";
import test from "node:test";
import { encodeDeployData, getContractAddress, keccak256 } from "viem";
import { expectedRouterRuntime, validateDraft, verifyDraftOnProviders } from "./verify-base-router-draft.mjs";

const owner="0x"+"11".repeat(20);
const artifact={abi:[{type:"constructor",stateMutability:"nonpayable",inputs:[
  {name:"treasury",type:"address"},{name:"manager",type:"address"}]}],evm:{bytecode:{object:"6000"},
  deployedBytecode:{object:"60"+"00".repeat(32)+"00",immutableReferences:{"41":[{start:1,length:32}]}}}};
function fixture() {
  const data=encodeDeployData({abi:artifact.abi,bytecode:"0x6000",args:[owner,owner]});
  return {authorization:false,broadcast:false,predictedAddress:getContractAddress({from:owner,nonce:9n}),
    quote:{chainId:8453,deployer:owner,treasury:owner,invoiceManager:owner,
      expiresAt:new Date(Date.now()+60000).toISOString(),blockNumber:"123",
      constructorDataKeccak:keccak256(data),gasLimitWithBuffer:"100",maxFeePerGasWei:"3",
      priorityFeePerGasWei:"1",l1FeeUpperBoundWei:"0",operatorFeeWei:"0",maxTotalFeeWei:"300",maxTotalFeeEth:"0.0000000000000003"},
    transaction:{type:"eip1559",chainId:8453,from:owner,nonce:9,value:"0x0",gas:"0x64",
      maxFeePerGas:"0x3",maxPriorityFeePerGas:"0x1",data}};
}
function transport(disagree=false) {
  return async (url,options)=>{
    const req=JSON.parse(options.body);
    const results={eth_chainId:"0x2105",eth_getTransactionCount:"0x9",eth_getCode:"0x",
      eth_getBalance:"0x1000",eth_call:disagree&&url.includes("second")?"0x6002":expectedRouterRuntime(artifact,owner),eth_estimateGas:"0x60"};
    assert.ok(Object.hasOwn(results,req.method));
    return Response.json({jsonrpc:"2.0",id:1,result:results[req.method]});
  };
}
test("rejects altered or expired unsigned drafts",()=>{
  const d=fixture(); validateDraft(d,artifact);
  d.transaction.data="0x00"; assert.throws(()=>validateDraft(d,artifact));
  const e=fixture(); e.quote.expiresAt=new Date(0).toISOString(); assert.throws(()=>validateDraft(e,artifact));
});
test("compares read-only runtime evidence from two providers",async()=>{
  const result=await verifyDraftOnProviders(fixture(),artifact,["https://first.example","https://second.example"],transport());
  assert.equal(result.broadcast,false); assert.equal(result.providers.length,2);
  assert.equal(result.providers[0].runtimeSha256,result.providers[1].runtimeSha256);
});
test("rejects provider disagreement and duplicate origins",async()=>{
  const d=fixture();
  await assert.rejects(verifyDraftOnProviders(d,artifact,["https://first.example","https://second.example"],transport(true)),/runtime/);
  await assert.rejects(verifyDraftOnProviders(d,artifact,["https://first.example","https://first.example/path"],transport()),/independent/);
});

test("rejects matching but incorrect runtimes and unexpected immutable layouts",async()=>{
  const wrong = async (url, options) => {
    const request = JSON.parse(options.body);
    if (request.method === "eth_call") return Response.json({jsonrpc:"2.0",id:1,result:"0x6001"});
    return transport()(url,options);
  };
  await assert.rejects(verifyDraftOnProviders(fixture(),artifact,["https://first.example","https://second.example"],wrong),/runtime/);
  const changed=structuredClone(artifact);
  changed.evm.deployedBytecode.immutableReferences["42"]=[{start:1,length:32}];
  assert.throws(()=>expectedRouterRuntime(changed,owner),/layout/);
  assert.throws(()=>expectedRouterRuntime(artifact,"0x00"),/treasury/);
});
