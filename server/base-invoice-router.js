import { createHash } from "node:crypto";
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, parseAbi, verifyMessage } from "viem";
import { paymentAuthorizationMessage } from "../sdk/payment-authorization.js";

export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const ROUTER_ABI = parseAbi([
  "function treasury() view returns (address)",
  "function invoiceManager() view returns (address)",
  "function paused() view returns (bool)",
  "function invoices(bytes32) view returns (address payer,uint128 amount,uint64 expiresAt,uint8 status)",
  "function createInvoice(bytes32 invoiceId,address payer,uint128 amount,uint64 expiresAt)",
  "function cancelInvoice(bytes32 invoiceId)",
  "function setPaused(bool paused)",
  "function payInvoice(bytes32 invoiceId)",
  "event InvoicePaid(bytes32 indexed invoiceId,address indexed payer,address indexed token,uint256 amount)"
]);
const TOKEN_ABI=parseAbi(["function approve(address spender,uint256 amount) returns (bool)",
  "event Transfer(address indexed from,address indexed to,uint256 value)"]);
const addr=v=>typeof v==="string"&&/^0x[0-9a-f]{40}$/i.test(v)&&!/^0x0{40}$/i.test(v);
const hash=v=>typeof v==="string"&&/^0x[0-9a-f]{64}$/i.test(v);
const lower=v=>typeof v==="string"?v.toLowerCase():"";
const quantity=v=>{if(typeof v!=="string"||!/^0x[0-9a-f]+$/i.test(v))throw Error("invalid_rpc_quantity");return BigInt(v);};

function invoice(order) {
  if (!order||Number(order.chainId)!==8453||lower(order.tokenAddress)!==lower(BASE_USDC)||
      !hash(order.orderHash)||!addr(order.recipient)||!addr(order.expectedPayer)||
      lower(order.expectedPayer)===lower(order.recipient)||typeof order.amountAtomic!=="string"||
      !/^[1-9][0-9]*$/.test(order.amountAtomic))throw Error("invalid_router_order");
  const amount=BigInt(order.amountAtomic), expires=Math.floor(Date.parse(order.expiresAt)/1000);
  if(amount>1000000000000n||!Number.isSafeInteger(expires)||expires<=0)throw Error("invalid_router_order");
  return {id:order.orderHash,payer:order.expectedPayer,amount,expires:BigInt(expires)};
}
function configAddress(router) {if(!addr(router))throw Error("invalid_router_address");}
export function buildRouterInvoiceCalls(order,router) {
  configAddress(router); const i=invoice(order);
  // Unsigned calldata only. The manager and payer must separately review their own transactions.
  return {
    create:{to:router,data:encodeFunctionData({abi:ROUTER_ABI,functionName:"createInvoice",args:[i.id,i.payer,i.amount,i.expires]})},
    approveExact:{to:BASE_USDC,data:encodeFunctionData({abi:TOKEN_ABI,functionName:"approve",args:[router,i.amount]})},
    pay:{to:router,data:encodeFunctionData({abi:ROUTER_ABI,functionName:"payInvoice",args:[i.id]})},
    cancel:{to:router,data:encodeFunctionData({abi:ROUTER_ABI,functionName:"cancelInvoice",args:[i.id]})}
  };
}
async function rpc(url,method,params,fetchImpl) {
  try {
    const r=await fetchImpl(url,{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),redirect:"error",signal:AbortSignal.timeout(12000)});
    const j=await r.json(); if(!r.ok||j.id!==1||j.error||!Object.hasOwn(j,"result"))throw Error();
    return j.result;
  } catch {throw Error("router_rpc_unavailable");}
}
function event(log,abi,name) {
  try {const decoded=decodeEventLog({abi,data:log.data,topics:log.topics,strict:true});
    return decoded.eventName===name?decoded.args:null;} catch {return null;}
}

/** Verify an existing router payment. Orders and runtime hash must come from trusted
 * server configuration. The claim callback must atomically reject reused hashes.
 * This module never signs, broadcasts, or grants an allowance.
 */
export async function verifyBaseRouterPayment({order,router,runtimeSha256,transactionHash,payerAuthorization,
  rpcUrls,claimTxHash,fetchImpl=fetch}) {
  configAddress(router); const i=invoice(order);
  if(!["pending","expired"].includes(order.status)||!hash(transactionHash)||!/^[0-9a-f]{64}$/i.test(runtimeSha256||"")||
    !Array.isArray(rpcUrls)||rpcUrls.length!==2||rpcUrls.some(u=>new URL(u).protocol!=="https:")||
    new Set(rpcUrls.map(u=>new URL(u).origin)).size!==2||typeof claimTxHash!=="function")throw Error("invalid_router_verification");
  if(!await verifyMessage({address:i.payer,message:paymentAuthorizationMessage(order,transactionHash),signature:payerAuthorization}).catch(()=>false))
    throw Error("invalid_payer_authorization");
  const expectedData=buildRouterInvoiceCalls(order,router).pay.data;
  const checks=await Promise.all(rpcUrls.map(async url=>{
    const call=(method,params)=>rpc(url,method,params,fetchImpl);
    const [chain,tx,receipt,finalized]=await Promise.all([call("eth_chainId",[]),
      call("eth_getTransactionByHash",[transactionHash]),call("eth_getTransactionReceipt",[transactionHash]),
      call("eth_getBlockByNumber",["finalized",false])]);
    if (!tx || !receipt) throw Error("router_transaction_awaiting_indexing");
    if(quantity(chain)!==8453n||!tx||!receipt||lower(tx.hash)!==lower(transactionHash)||
      lower(receipt.transactionHash)!==lower(transactionHash)||lower(tx.from)!==lower(i.payer)||
      lower(tx.to)!==lower(router)||lower(tx.input)!==lower(expectedData)||quantity(tx.value)!==0n||
      receipt.status!=="0x1"||!hash(receipt.blockHash)||lower(tx.blockHash)!==lower(receipt.blockHash))
      throw Error("router_transaction_mismatch");
    const block=receipt.blockNumber;
    const [canonical,code,treasury]=await Promise.all([call("eth_getBlockByNumber",[block,false]),
      call("eth_getCode",[router,block]),call("eth_call",[{to:router,data:encodeFunctionData({abi:ROUTER_ABI,functionName:"treasury"})},block])]);
    if(typeof code!=="string"||!/^0x(?:[0-9a-f]{2})+$/i.test(code)||
      createHash("sha256").update(Buffer.from(code.slice(2),"hex")).digest("hex")!==runtimeSha256.toLowerCase()||
      lower(canonical?.hash)!==lower(receipt.blockHash)||quantity(canonical.number)!==quantity(block)||
      lower(decodeFunctionResult({abi:ROUTER_ABI,functionName:"treasury",data:treasury}))!==lower(order.recipient))
      throw Error("router_code_or_treasury_mismatch");
    const time=quantity(canonical.timestamp)*1000n, created=Date.parse(order.createdAt), expires=Date.parse(order.expiresAt);
    if(!Number.isFinite(created)||!Number.isFinite(expires)||time<BigInt(Math.floor(created/1000)*1000)||time>=i.expires*1000n)
      throw Error("router_payment_outside_window");
    let invoices=0, transfers=0;
    for(const log of receipt.logs||[]) {
      if(lower(log.address)===lower(router)) {
        const e=event(log,ROUTER_ABI,"InvoicePaid");
        if(e&&lower(e.invoiceId)===lower(i.id)&&lower(e.payer)===lower(i.payer)&&
          lower(e.token)===lower(BASE_USDC)&&e.amount===i.amount)invoices++;
      }
      if(lower(log.address)===lower(BASE_USDC)) {
        const e=event(log,TOKEN_ABI,"Transfer");
        if(e&&lower(e.from)===lower(i.payer)&&lower(e.to)===lower(order.recipient)&&e.value===i.amount)transfers++;
      }
    }
    if(invoices!==1||transfers!==1)throw Error("router_payment_events_mismatch");
    return {block:quantity(block).toString(),blockHash:lower(receipt.blockHash),finalized:quantity(finalized?.number)>=quantity(block)};
  }));
  if(checks[0].block!==checks[1].block||checks[0].blockHash!==checks[1].blockHash)throw Error("router_providers_disagree");
  if(checks.some(c=>!c.finalized))return {state:"pending",transactionHash:lower(transactionHash)};
  if(await claimTxHash({transactionHash:lower(transactionHash),orderId:order.id,blockNumber:checks[0].block,payer:i.payer,allowExpired:true})!==true) {
    const error=Error("transaction_already_claimed"); error.code="transaction_already_claimed"; throw error;
  }
  return {state:"confirmed",orderId:order.id,transactionHash:lower(transactionHash),blockNumber:checks[0].block,
    payer:i.payer,recipient:order.recipient,amountAtomic:i.amount.toString(),finalityStatus:"finalized"};
}

/** Check the registered invoice and pause state at a common finalized block.
 * Readiness is advisory. The contract enforces the same conditions on payment.
 */
export async function inspectRouterInvoice({order,router,runtimeSha256,rpcUrls,fetchImpl=fetch}) {
  configAddress(router); const i=invoice(order);
  if(!/^[0-9a-f]{64}$/i.test(runtimeSha256||"")||!Array.isArray(rpcUrls)||rpcUrls.length!==2||
    rpcUrls.some(u=>new URL(u).protocol!=="https:")||new Set(rpcUrls.map(u=>new URL(u).origin)).size!==2)
    throw Error("invalid_router_configuration");
  const heads=await Promise.all(rpcUrls.map(async url=>{
    const [chain,head]=await Promise.all([rpc(url,"eth_chainId",[],fetchImpl),rpc(url,"eth_getBlockByNumber",["finalized",false],fetchImpl)]);
    if(quantity(chain)!==8453n)throw Error("router_wrong_chain");
    return quantity(head?.number);
  }));
  const height=heads[0]<heads[1]?heads[0]:heads[1],block=`0x${height.toString(16)}`;
  const checks=await Promise.all(rpcUrls.map(async url=>{
    const call=(functionName,args=[])=>rpc(url,"eth_call",[{to:router,data:encodeFunctionData({abi:ROUTER_ABI,functionName,args})},block],fetchImpl);
    const [canonical,code,treasury,paused,record]=await Promise.all([
      rpc(url,"eth_getBlockByNumber",[block,false],fetchImpl),rpc(url,"eth_getCode",[router,block],fetchImpl),
      call("treasury"),call("paused"),call("invoices",[i.id])]);
    if(typeof code!=="string"||!/^0x(?:[0-9a-f]{2})+$/i.test(code)||
      createHash("sha256").update(Buffer.from(code.slice(2),"hex")).digest("hex")!==runtimeSha256.toLowerCase()||
      lower(decodeFunctionResult({abi:ROUTER_ABI,functionName:"treasury",data:treasury}))!==lower(order.recipient)||
      !hash(canonical?.hash)||quantity(canonical.number)!==height)throw Error("router_code_or_treasury_mismatch");
    const [payer,amount,expires,status]=decodeFunctionResult({abi:ROUTER_ABI,functionName:"invoices",data:record});
    const isPaused=decodeFunctionResult({abi:ROUTER_ABI,functionName:"paused",data:paused});
    const matches=lower(payer)===lower(i.payer)&&amount===i.amount&&expires===i.expires;
    return {blockHash:lower(canonical.hash),state:status===0?"awaiting_registration":
      !matches?"invoice_mismatch":status===2?"paid":status===3?"cancelled":status!==1?"invoice_mismatch":isPaused?"paused":"ready"};
  }));
  if(checks[0].blockHash!==checks[1].blockHash||checks[0].state!==checks[1].state)throw Error("router_providers_disagree");
  return {state:checks[0].state,finalizedBlock:height.toString()};
}
