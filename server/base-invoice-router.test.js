import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { encodeAbiParameters, encodeEventTopics, parseAbi, decodeFunctionData } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { BASE_USDC, ROUTER_ABI, buildRouterInvoiceCalls, verifyBaseRouterPayment } from "./base-invoice-router.js";
import { paymentAuthorizationMessage } from "../sdk/payment-authorization.js";

// Public deterministic fixture only. Never fund or use this test account.
const payer=privateKeyToAccount("0x"+"00".repeat(31)+"01");
const recipient="0x"+"22".repeat(20),router="0x"+"33".repeat(20),txHash="0x"+"44".repeat(32),blockHash="0x"+"55".repeat(32);
const order={id:"test-order",status:"pending",chainId:8453,tokenAddress:BASE_USDC,recipient,
  expectedPayer:payer.address,amountAtomic:"10000",orderHash:"0x"+"66".repeat(32),
  createdAt:new Date(1700000000000).toISOString(),expiresAt:new Date(1700000900000).toISOString()};
const code="0x6001",runtimeSha256=createHash("sha256").update(Buffer.from("6001","hex")).digest("hex");
const tokenAbi=parseAbi(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
function logs() {
  const data=encodeAbiParameters([{type:"uint256"}],[10000n]);
  return [{address:router,data,topics:encodeEventTopics({abi:ROUTER_ABI,eventName:"InvoicePaid",
    args:{invoiceId:order.orderHash,payer:payer.address,token:BASE_USDC}})},
    {address:BASE_USDC,data,topics:encodeEventTopics({abi:tokenAbi,eventName:"Transfer",args:{from:payer.address,to:recipient}})}];
}
function transport({finalized=true,badCode=false,missingEvent=false}={}) {
  return async (url,options)=>{
    const {method,params}=JSON.parse(options.body);
    const result=method==="eth_chainId"?"0x2105":
      method==="eth_getTransactionByHash"?{hash:txHash,from:payer.address,to:router,value:"0x0",
        input:buildRouterInvoiceCalls(order,router).pay.data,blockHash}:
      method==="eth_getTransactionReceipt"?{transactionHash:txHash,status:"0x1",blockHash,blockNumber:"0x10",logs:missingEvent?logs().slice(1):logs()}:
      method==="eth_getBlockByNumber"?params[0]==="finalized"?{number:finalized?"0x20":"0xf"}:
        {number:"0x10",hash:blockHash,timestamp:"0x6553f10a"}:
      method==="eth_getCode"?badCode&&url.includes("second")?"0x6002":code:
      method==="eth_call"?"0x"+recipient.slice(2).padStart(64,"0"):undefined;
    assert.notEqual(result,undefined);
    return Response.json({jsonrpc:"2.0",id:1,result});
  };
}
async function args(options={}) {
  return {order,router,runtimeSha256,transactionHash:txHash,
    payerAuthorization:await payer.signMessage({message:paymentAuthorizationMessage(order,txHash)}),
    rpcUrls:["https://first.example","https://second.example"],fetchImpl:transport(options),
    claimTxHash:async()=>true};
}
test("unsigned calls bind exact amount, payer, invoice and expiry",()=>{
  const calls=buildRouterInvoiceCalls(order,router);
  const approve=decodeFunctionData({abi:parseAbi(["function approve(address,uint256) returns (bool)"]),data:calls.approveExact.data});
  assert.equal(approve.args[0].toLowerCase(),router);assert.equal(approve.args[1],10000n);
  const create=decodeFunctionData({abi:ROUTER_ABI,data:calls.create.data});
  assert.equal(create.args[0],order.orderHash);assert.equal(create.args[1],payer.address);
  assert.equal(create.args[3],1700000900n);
});
test("verifies both events and atomically claims a finalized payment",async()=>{
  let count=0;const a=await args();a.claimTxHash=async x=>{count++;assert.equal(x.orderId,order.id);return true};
  assert.equal((await verifyBaseRouterPayment(a)).state,"confirmed");assert.equal(count,1);
});

test("recovers a payment included before expiry after the order expires",async()=>{
  const a=await args(); a.order={...order,status:"expired"};
  a.claimTxHash=async claim=>{assert.equal(claim.allowExpired,true);return true;};
  assert.equal((await verifyBaseRouterPayment(a)).state,"confirmed");
  const late=await args(); late.order={...order,status:"expired",expiresAt:order.createdAt};
  let claimed=false;late.claimTxHash=async()=>{claimed=true;return true;};
  await assert.rejects(verifyBaseRouterPayment(late),/invalid_router_order|outside_window/);
  assert.equal(claimed,false);
});

test("an unindexed transaction remains retryable without claiming it",async()=>{
  const a=await args(); const original=a.fetchImpl; let claimed=false;
  a.fetchImpl=async(url,options)=>{
    if(JSON.parse(options.body).method==="eth_getTransactionReceipt")return Response.json({jsonrpc:"2.0",id:1,result:null});
    return original(url,options);
  };
  a.claimTxHash=async()=>{claimed=true;return true;};
  await assert.rejects(verifyBaseRouterPayment(a),/router_transaction_awaiting_indexing/);
  assert.equal(claimed,false);
});
test("never claims pending, mismatched code, missing events or duplicate payments",async()=>{
  let count=0;const a=await args({finalized:false});a.claimTxHash=async()=>{count++;return true};
  assert.equal((await verifyBaseRouterPayment(a)).state,"pending");assert.equal(count,0);
  await assert.rejects(verifyBaseRouterPayment(await args({badCode:true})),/code_or_treasury/);
  await assert.rejects(verifyBaseRouterPayment(await args({missingEvent:true})),/events_mismatch/);
  const duplicate=await args();duplicate.claimTxHash=async()=>false;
  await assert.rejects(verifyBaseRouterPayment(duplicate),/already_claimed/);
});
test("rejects unbound orders and signatures",async()=>{
  assert.throws(()=>buildRouterInvoiceCalls({...order,expectedPayer:null},router),/invalid_router_order/);
  const a=await args();a.payerAuthorization="0x00";
  await assert.rejects(verifyBaseRouterPayment(a),/invalid_payer_authorization/);
});

test("checks finalized invoice registration and pause before exposing payment",async()=>{
  const { encodeFunctionResult }=await import("viem");
  const blockHash="0x"+"77".repeat(32);
  const rpcUrls=["https://first.example","https://second.example"];
  const { inspectRouterInvoice }=await import("./base-invoice-router.js");
  const transportFor=(state)=>async(_url,options)=>{
    const {method,params}=JSON.parse(options.body);
    let result;
    if(method==="eth_chainId")result="0x2105";
    else if(method==="eth_getBlockByNumber")result={number:"0x10",hash:blockHash};
    else if(method==="eth_getCode")result=code;
    else if(method==="eth_call"){
      const selector=params[0].data.slice(0,10);
      const [functionName,value]=selector==="0x61d027b3"?["treasury",recipient]:
        selector==="0x5c975abb"?["paused",state==="paused"]:
        ["invoices",[payer.address,10000n,1700000900n,state==="missing"?0:1]];
      result=encodeFunctionResult({abi:ROUTER_ABI,functionName,result:value});
    } else throw Error("unexpected method");
    return Response.json({jsonrpc:"2.0",id:1,result});
  };
  for(const [state,expected] of [["ready","ready"],["paused","paused"],["missing","awaiting_registration"]]){
    const result=await inspectRouterInvoice({order,router,runtimeSha256,rpcUrls,fetchImpl:transportFor(state)});
    assert.equal(result.state,expected);
  }
});
