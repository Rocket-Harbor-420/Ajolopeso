import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { runInThisContext, Script } from "node:vm";

const bundle=readFileSync(new URL("./production-payments.bundle.js",import.meta.url),"utf8");
const {createProductionPayments}=runInThisContext(bundle+"\n;AjolopesoProductionPayments;");
const migration=readFileSync(new URL("../drizzle/0010_production_payment_orders.sql",import.meta.url),"utf8");
function database() {
  const sqlite=new DatabaseSync(":memory:"); sqlite.exec(migration.replaceAll("--> statement-breakpoint",""));
  const prepare=sql=>{
    let values=[];
    const statement={bind(...args){values=args;return statement;},
      async first(){return sqlite.prepare(sql).get(...values) || null;},
      async run(){const result=sqlite.prepare(sql).run(...values);return {meta:{changes:Number(result.changes)}};}};
    return statement;
  };
  return {prepare, sqlite, async batch(statements) {
    sqlite.exec("BEGIN"); try {const results=[];for (const statement of statements) results.push(await statement.run());sqlite.exec("COMMIT");return results;}
    catch(error){sqlite.exec("ROLLBACK");throw error;}
  }};
}
function setup(verify) {
  const db=database();
  const env={AJOLPESO_DB:db,AJOP_PRODUCTION_ENABLED:"true",AJOP_PRODUCTION_RECIPIENT:"0x"+"1".repeat(40),
    AJOP_PRODUCTION_MAX_ATOMIC:"100000000",AJOP_PRODUCTION_MERCHANT_KEY:"m".repeat(32),AJOP_PRODUCTION_OPERATOR_KEY:"o".repeat(32),
    AJOP_BASE_RPC_PRIMARY:"https://one.example",AJOP_BASE_RPC_SECONDARY:"https://two.example"};
  const handler=createProductionPayments({verify,now:()=>Date.parse("2026-12-17T12:00:00Z")});
  async function call(path,{method="GET",key="m".repeat(32),checkoutToken,body,idempotency}={}) {
    const headers={}; if(checkoutToken) headers.authorization="Checkout "+checkoutToken; else if(key) headers.authorization="Bearer "+key;
    if(idempotency) headers["idempotency-key"]=idempotency;
    const res=await handler(new Request("https://example.test/api/v1/production"+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})}),env);
    return {status:res.status,data:await res.json()};
  }
  return {env,db,call,close:()=>db.sqlite.close()};
}
const orderInput={method:"POST",idempotency:"order-key-00000001",body:{amountAtomic:"2500000",reference:"order-1"}};
async function unpause(call) {return call("/control",{method:"POST",key:"o".repeat(32),body:{paused:false}});}

test("defaults to unavailable and rejects missing or shared credentials",async()=>{
  const t=setup();t.env.AJOP_PRODUCTION_ENABLED="false";
  assert.equal((await t.call("/health",{key:null})).data.configured,false);
  assert.equal((await t.call("/orders",orderInput)).status,503);
  t.env.AJOP_PRODUCTION_ENABLED="true";t.env.AJOP_PRODUCTION_OPERATOR_KEY=t.env.AJOP_PRODUCTION_MERCHANT_KEY;
  assert.equal((await t.call("/orders",orderInput)).status,503);t.close();
});
test("requires operator unpause and records the change",async()=>{
  const t=setup();assert.equal((await t.call("/health",{key:null})).data.paused,true);
  assert.equal((await t.call("/orders",orderInput)).status,503);
  assert.equal((await t.call("/control",{method:"POST",body:{paused:false}})).status,401);
  assert.equal((await unpause(t.call)).status,200);
  assert.equal(t.db.sqlite.prepare("SELECT count(*) AS n FROM production_payment_control_audit").get().n,1);t.close();
});
test("creates idempotent bounded orders and rejects conflicts",async()=>{
  const t=setup();await unpause(t.call);
  const a=await t.call("/orders",orderInput),b=await t.call("/orders",orderInput);
  assert.equal(a.status,201);assert.equal(b.status,200);assert.equal(a.data.order.id,b.data.order.id);
  assert.equal((await t.call("/orders",{...orderInput,body:{...orderInput.body,amountAtomic:"3"}})).status,409);
  assert.equal((await t.call("/orders",{...orderInput,idempotency:"another-key-000001",body:{...orderInput.body,amountAtomic:"100000001"}})).status,400);
  assert.equal((await t.call("/orders/"+a.data.order.id,{key:null})).status,401);t.close();
});
test("persists a verified receipt once and rejects a second order using it",async()=>{
  const hash="0x"+"a".repeat(64), payer="0x"+"2".repeat(40);
  const t=setup(async({claimTxHash,orderId})=>{
    if (!await claimTxHash({transactionHash:hash,orderId,blockNumber:"123",payer})) {
      const e=new Error("duplicate");e.code="transaction_already_claimed";throw e;
    }
    return {state:"confirmed",transactionHash:hash};
  });
  await unpause(t.call);
  const a=await t.call("/orders",orderInput);
  const b=await t.call("/orders",{...orderInput,idempotency:"order-key-00000002"});
  const verify={method:"POST",body:{transactionHash:hash,payerAuthorization:"test"}};
  assert.equal((await t.call(`/orders/${a.data.order.id}/verify`,verify)).data.order.status,"confirmed");
  assert.equal((await t.call(`/orders/${a.data.order.id}/verify`,verify)).status,200);
  assert.equal((await t.call(`/orders/${b.data.order.id}/verify`,verify)).status,409);t.close();
});
test("returns an order-bound authorization message and pauses new intake",async()=>{
  const t=setup();await unpause(t.call);const a=await t.call("/orders",orderInput);
  const r=await t.call(`/orders/${a.data.order.id}/authorization`,{method:"POST",body:{transactionHash:"0x"+"a".repeat(64)}});
  assert.equal(r.status,200);assert.match(r.data.message,new RegExp(a.data.order.id));
  await t.call("/control",{method:"POST",key:"o".repeat(32),body:{paused:true}});
  assert.equal((await t.call("/orders",{...orderInput,idempotency:"order-key-00000003"})).status,503);t.close();
});

test("checkout links are scoped to one order and respect the pause",async()=>{
  const t=setup();await unpause(t.call);
  const a=await t.call("/orders",orderInput);
  const b=await t.call("/orders",{...orderInput,idempotency:"order-key-00000002"});
  const link=new URL(a.data.checkoutUrl), params=new URLSearchParams(link.hash.slice(1));
  const token=params.get("token"), id=params.get("id");
  assert.equal(id,a.data.order.id);assert.match(token,/^[a-f0-9]{64}$/);
  const read=await t.call("/checkout/"+id,{checkoutToken:token});
  assert.equal(read.status,200);assert.equal(read.data.order.canPay,true);
  assert.equal("reference" in read.data.order,false);
  assert.equal((await t.call("/checkout/"+b.data.order.id,{checkoutToken:token})).status,401);
  assert.equal((await t.call("/checkout/"+id,{key:null})).status,401);
  assert.equal((await t.call("/control",{method:"POST",checkoutToken:token,body:{paused:true}})).status,401);
  const auth=await t.call("/checkout/"+id+"/authorization",{method:"POST",checkoutToken:token,body:{transactionHash:"0x"+"a".repeat(64)}});
  assert.equal(auth.status,200);assert.match(auth.data.message,new RegExp(id));
  await t.call("/control",{method:"POST",key:"o".repeat(32),body:{paused:true}});
  assert.equal((await t.call("/checkout/"+id,{checkoutToken:token})).data.order.canPay,false);
  t.close();
});

test("checkout assets are served with a restrictive policy and valid JavaScript",async()=>{
  const t=setup();
  const get=path=>createProductionPayments()(new Request("https://example.test/api/v1/production"+path),t.env);
  const html=await get("/checkout-ui");assert.match(html.headers.get("content-security-policy"),/frame-ancestors 'none'/);
  assert.match(await html.text(),/checkout-ui\.js/);
  const js=await get("/checkout-ui.js");new Script(await js.text());
  assert.equal((await get("/checkout-ui.css")).status,200);t.close();
});

test("verifies a signed Base USDC receipt against two simulated RPC providers",async()=>{
  const t=setup();
  const id="12345678-1234-1234-1234-123456789abc", hash="0x"+"a".repeat(64), block="0x"+"c".repeat(64);
  const payer="0x19e7e376e7c213b7e7e7e46cc70a5dd086daff2a", recipient=t.env.AJOP_PRODUCTION_RECIPIENT;
  const token="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const signature="0xf2d07fcfc75c713eb1d3ecb3dacc9112199d687737de7c3e6af8c3a085fd15612ce8e6e4886140e9433afb6cdcb3ecc548d544beacd3b8de795275e645e2f0141b";
  t.db.sqlite.prepare(`INSERT INTO production_payment_orders
    (id,idempotency_hash,request_hash,order_hash,reference,recipient,amount_atomic,created_at,expires_at,status)
    VALUES(?,?,?,?,?,?,?,?,?,'pending')`).run(id,"fixture-key","fixture-request","0x"+"b".repeat(64),"fixture",recipient,"2500000","2026-12-17T12:00:00Z","2026-12-17T12:15:00Z");
  const word=value=>value.replace(/^0x/,"").toLowerCase().padStart(64,"0");
  const timestamp="0x"+Math.floor(Date.parse("2026-12-17T12:00:05Z")/1000).toString(16);
  const tx={hash,blockHash:block,from:payer,to:token,value:"0x0",input:"0xa9059cbb"+word(recipient)+word("0x2625a0")};
  const receipt={transactionHash:hash,blockNumber:"0x64",blockHash:block,status:"0x1",logs:[{
    address:token,topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0x"+word(payer),"0x"+word(recipient)],data:"0x"+word("0x2625a0")}]};
  const original=globalThis.fetch, providers=new Set();
  globalThis.fetch=async(url,options)=>{
    providers.add(new URL(url).origin);
    const {method,params}=JSON.parse(options.body);
    const result=method==="eth_chainId"?"0x2105":method==="eth_getTransactionByHash"?tx:
      method==="eth_getTransactionReceipt"?receipt:method==="eth_getBlockByNumber"?
      (params[0]==="0x64"?{number:"0x64",hash:block,timestamp}:{number:"0x80",hash:block,timestamp}):null;
    return Response.json({jsonrpc:"2.0",id:1,result});
  };
  try {
    const result=await t.call(`/orders/${id}/verify`,{method:"POST",body:{transactionHash:hash,payerAuthorization:signature}});
    assert.equal(result.status,200,JSON.stringify(result.data));
    assert.equal(result.data.verification.state,"confirmed");
    assert.equal(result.data.order.status,"confirmed");assert.equal(providers.size,2);
  } finally {globalThis.fetch=original;t.close();}
});
