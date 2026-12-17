import { verifyAjopBaseUsdcPayment } from "./vendor/sdk/merchant-verifier.js";
import { paymentAuthorizationMessage } from "./vendor/sdk/payment-authorization.js";
import { checkoutHtml, checkoutScript, checkoutStyle } from "./production-checkout-ui.mjs";

const TOKEN = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const HASH = /^0x[0-9a-f]{64}$/i;
const BASE = "/api/v1/production";
const encoder = new TextEncoder();

async function digest(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
async function matches(actual, expected) {
  if (typeof expected !== "string" || expected.length < 32 || typeof actual !== "string") return false;
  const [a,b] = await Promise.all([digest(actual), digest(expected)]);
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function checkoutToken(key, order) {
  const secret=await crypto.subtle.importKey("raw",encoder.encode(key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const bytes=new Uint8Array(await crypto.subtle.sign("HMAC",secret,encoder.encode(
    "ajop-checkout-v1:"+order.id+":"+order.orderHash.toLowerCase())));
  return Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("");
}
function publicOrder(order, canPay) {
  const {id,chainId,tokenAddress,recipient,amountAtomic,orderHash,status,expiresAt,transactionHash}=order;
  return {id,chainId,tokenAddress,recipient,amountAtomic,orderHash,status,expiresAt,transactionHash,canPay};
}
function checkoutAsset(content, type) {
  return new Response(content,{headers:{"content-type":type,"cache-control":"no-store",
    "referrer-policy":"no-referrer","x-content-type-options":"nosniff",
    "content-security-policy":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
}
function reply(body, status=200) {
  return Response.json(body, { status, headers: { "cache-control":"no-store", "x-content-type-options":"nosniff" } });
}
function config(env) {
  const recipient = env.AJOP_PRODUCTION_RECIPIENT;
  const max = env.AJOP_PRODUCTION_MAX_ATOMIC;
  const urls = [env.AJOP_BASE_RPC_PRIMARY, env.AJOP_BASE_RPC_SECONDARY];
  if (env.AJOP_PRODUCTION_ENABLED !== "true" || !env.AJOLPESO_DB ||
      !ADDRESS.test(recipient || "") || /^0x0{40}$/i.test(recipient || "") ||
      !/^[1-9][0-9]{0,17}$/.test(max || "") ||
      typeof env.AJOP_PRODUCTION_MERCHANT_KEY !== "string" || env.AJOP_PRODUCTION_MERCHANT_KEY.length < 32 ||
      typeof env.AJOP_PRODUCTION_OPERATOR_KEY !== "string" || env.AJOP_PRODUCTION_OPERATOR_KEY.length < 32 ||
      env.AJOP_PRODUCTION_MERCHANT_KEY === env.AJOP_PRODUCTION_OPERATOR_KEY) return null;
  try {
    const parsed = urls.map(url => new URL(url));
    if (parsed.some(url => url.protocol !== "https:" || url.username || url.password || url.hash) || parsed[0].origin === parsed[1].origin) return null;
  } catch { return null; }
  return { recipient:recipient.toLowerCase(), max:BigInt(max), urls };
}
async function body(request) {
  if (!request.body) throw new Error("invalid_body");
  const reader = request.body.getReader();
  const chunks=[]; let size=0;
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>4096) { await reader.cancel(); throw new Error("invalid_body"); }
    chunks.push(value);
  }
  const bytes=new Uint8Array(size); let offset=0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset+=chunk.byteLength; }
  const parsed=JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid_body");
  return parsed;
}
function orderFrom(row) {
  if (!row) return null;
  return { id:row.id, chainId:8453, tokenAddress:TOKEN, recipient:row.recipient,
    amountAtomic:row.amount_atomic, orderHash:row.order_hash, status:row.status,
    createdAt:row.created_at, expiresAt:row.expires_at, transactionHash:row.transaction_hash,
    payer:row.payer, blockNumber:row.block_number, confirmedAt:row.confirmed_at, reference:row.reference };
}
async function paused(db) {
  const row=await db.prepare("SELECT paused FROM production_payment_control WHERE id=1").first();
  return row?.paused !== 0;
}
async function load(db,id) {
  return orderFrom(await db.prepare("SELECT * FROM production_payment_orders WHERE id=?").bind(id).first());
}

// Production stays disabled until configuration and a separate persistent operator action exist.
export function createProductionPayments({ verify=verifyAjopBaseUsdcPayment, now=Date.now }={}) {
  return async function productionPayments(request,env) {
    const url=new URL(request.url);
    let path=url.pathname;
    if (path!==BASE && !path.startsWith(BASE+"/")) return null;
    if (request.method==="GET") {
      if (path===BASE+"/checkout-ui") return checkoutAsset(checkoutHtml,"text/html; charset=utf-8");
      if (path===BASE+"/checkout-ui.js") return checkoutAsset(checkoutScript,"text/javascript; charset=utf-8");
      if (path===BASE+"/checkout-ui.css") return checkoutAsset(checkoutStyle,"text/css; charset=utf-8");
    }
    const db=env?.AJOLPESO_DB;
    const cfg=config(env || {});
    if (path===BASE+"/health" && request.method==="GET") {
      try {
        const isPaused=db ? await paused(db) : true;
        return reply({service:"base-usdc-commercial",configured:!!cfg,paused:!cfg || isPaused,
          chainId:8453,asset:"USDC"}, db ? 200 : 503);
      } catch { return reply({error:"production_storage_unavailable"},503); }
    }
    if (!cfg) return reply({error:"production_not_configured"},503);
    const checkout=path.match(/^\/api\/v1\/production\/checkout\/([a-f0-9-]{36})(?:\/(authorization|verify))?$/i);
    let checkoutOrder=null;
    if (checkout) {
      const token=request.headers.get("authorization")?.match(/^Checkout ([a-f0-9]{64})$/)?.[1];
      if (!token) return reply({error:"unauthorized"},401);
      try { checkoutOrder=await load(db,checkout[1]); } catch { return reply({error:"production_storage_unavailable"},503); }
      if (!checkoutOrder || !await matches(token,await checkoutToken(env.AJOP_PRODUCTION_OPERATOR_KEY,checkoutOrder)))
        return reply({error:"unauthorized"},401);
      path=BASE+"/orders/"+checkout[1]+(checkout[2]?"/"+checkout[2]:"");
    }
    const bearer=request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/)?.[1];
    const control=path===BASE+"/control";
    if (!checkout && !await matches(bearer,control ? env.AJOP_PRODUCTION_OPERATOR_KEY : env.AJOP_PRODUCTION_MERCHANT_KEY)) {
      return reply({error:"unauthorized"},401);
    }
    try {
      if (control && request.method==="GET") return reply({paused:await paused(db)});
      if (control && request.method==="POST") {
        const input=await body(request);
        if (typeof input.paused!=="boolean") return reply({error:"invalid_control"},400);
        const time=new Date(now()).toISOString();
        await db.batch([
          db.prepare("INSERT INTO production_payment_control(id,paused,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET paused=excluded.paused,updated_at=excluded.updated_at").bind(input.paused?1:0,time),
          db.prepare("INSERT INTO production_payment_control_audit(id,paused,changed_at) VALUES(?,?,?)").bind(crypto.randomUUID(),input.paused?1:0,time),
        ]);
        return reply({paused:input.paused});
      }
      if (path===BASE+"/orders" && request.method==="POST") {
        if (await paused(db)) return reply({error:"payment_intake_paused"},503);
        const key=request.headers.get("idempotency-key");
        const input=await body(request);
        if (!key || !/^[a-z0-9_-]{16,128}$/i.test(key) || typeof input.amountAtomic!=="string" ||
            !/^[1-9][0-9]{0,17}$/.test(input.amountAtomic) || BigInt(input.amountAtomic)>cfg.max ||
            typeof input.reference!=="string" || !/^[a-z0-9_.:-]{1,80}$/i.test(input.reference)) return reply({error:"invalid_order"},400);
        const [keyHash,requestHash]=await Promise.all([digest(key),digest(JSON.stringify([input.amountAtomic,input.reference,cfg.recipient]))]);
        const id=crypto.randomUUID(), created=new Date(now()).toISOString(), expires=new Date(now()+15*60*1000).toISOString();
        const orderHash="0x"+await digest(JSON.stringify([id,8453,TOKEN.toLowerCase(),cfg.recipient,input.amountAtomic,input.reference,created,expires]));
        // The pause predicate is inside the insert to prevent a concurrent pause from admitting an order.
        const insert=await db.prepare(`INSERT INTO production_payment_orders
          (id,idempotency_hash,request_hash,order_hash,reference,recipient,amount_atomic,created_at,expires_at,status)
          SELECT ?,?,?,?,?,?,?,?,?, 'pending' WHERE EXISTS(SELECT 1 FROM production_payment_control WHERE id=1 AND paused=0)
          ON CONFLICT(idempotency_hash) DO NOTHING`).bind(id,keyHash,requestHash,orderHash,input.reference,cfg.recipient,input.amountAtomic,created,expires).run();
        const row=await db.prepare("SELECT * FROM production_payment_orders WHERE idempotency_hash=?").bind(keyHash).first();
        if (!row) return reply({error:"payment_intake_paused"},503);
        if (row.request_hash!==requestHash) return reply({error:"idempotency_conflict"},409);
        const order=orderFrom(row);
        const token=await checkoutToken(env.AJOP_PRODUCTION_OPERATOR_KEY,order);
        const checkoutUrl=url.origin+BASE+"/checkout-ui#id="+encodeURIComponent(order.id)+"&token="+token;
        return reply({order,checkoutUrl},insert.meta?.changes===1 ? 201 : 200);
      }
      const match=path.match(/^\/api\/v1\/production\/orders\/([a-f0-9-]{36})(?:\/(authorization|verify))?$/i);
      if (!match) return reply({error:"not_found"},404);
      const order=await load(db,match[1]);
      if (!order) return reply({error:"order_not_found"},404);
      if (!match[2] && request.method==="GET") {
        if (checkout) return reply({order:publicOrder(order,!await paused(db) && order.status==="pending" && Date.parse(order.expiresAt)>now())});
        return reply({order});
      }
      if (request.method!=="POST" || !match[2]) return reply({error:"method_not_allowed"},405);
      const input=await body(request);
      if (!HASH.test(input.transactionHash || "")) return reply({error:"invalid_transaction_hash"},400);
      if (match[2]==="authorization") return reply({message:paymentAuthorizationMessage(order,input.transactionHash)});
      if (order.status==="confirmed") {
        return order.transactionHash===input.transactionHash.toLowerCase() ? reply({order:checkout?publicOrder(order,false):order}) : reply({error:"order_already_confirmed"},409);
      }
      const result=await verify({rpcUrl:cfg.urls,orderId:order.id,transactionHash:input.transactionHash,
        payerAuthorization:input.payerAuthorization,minConfirmations:12,loadOrder:async()=>order,
        claimTxHash:async({transactionHash,orderId,blockNumber,payer})=>{
          try {
            const update=await db.prepare(`UPDATE production_payment_orders SET status='confirmed',transaction_hash=?,payer=?,block_number=?,confirmed_at=?
              WHERE id=? AND status='pending' AND transaction_hash IS NULL`).bind(transactionHash,payer,blockNumber,new Date(now()).toISOString(),orderId).run();
            if (update.meta?.changes===1) return true;
            const current=await load(db,orderId);
            return current?.status==="confirmed" && current.transactionHash===transactionHash;
          } catch (error) {
            if (/unique constraint failed/i.test(String(error?.message))) return false;
            throw error;
          }
        }});
      const updated=await load(db,order.id);
      return reply({verification:result,order:checkout?publicOrder(updated,false):updated});
    } catch (error) {
      if (error?.message==="invalid_body" || error instanceof SyntaxError) return reply({error:"invalid_body"},400);
      if (error?.code==="transaction_already_claimed") return reply({error:"transaction_already_claimed"},409);
      return reply({error:"production_request_unverified"},422);
    }
  };
}
export const productionPayments=createProductionPayments();
