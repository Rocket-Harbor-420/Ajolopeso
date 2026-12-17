const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY = /^[A-Za-z0-9._:-]{8,128}$/;
const KINDS = ["internal_validation","commercial","donation","grant","investment","other"];
const CURRENCIES = { USDC: 6, ETH: 18, MXN: 2, USD: 2 };
function reject(status, code) { const e = new Error(code); e.status = status; e.code = code; throw e; }
function ref(value, required = true) {
  if (!required && (value == null || value === "")) return null;
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,159}$/.test(value)) reject(400,"invalid_evidence_reference");
  return value;
}
function bucket(body) {
  if (!["general","restricted"].includes(body.bucket)) reject(400,"invalid_fund_bucket");
  if (body.bucket === "general" && body.restrictionRef) reject(400,"unexpected_restriction_reference");
  return { bucket: body.bucket, restrictionRef: ref(body.restrictionRef, body.bucket === "restricted") };
}
function exactFields(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !allowed.includes(k))) reject(400,"invalid_accounting_fields");
}
export function validateAccountingEntry(body) {
  if (body?.entryType === "receipt") {
    exactFields(body,["entryType","orderId","kind","bucket","restrictionRef","evidenceRef"]);
    if (!UUID.test(body.orderId || "") || !KINDS.includes(body.kind)) reject(400,"invalid_receipt_classification");
    if (body.kind === "internal_validation" && body.bucket !== "general") reject(400,"invalid_internal_bucket");
    return { entryType:"receipt", subjectId:body.orderId.toLowerCase(), kind:body.kind, ...bucket(body), evidenceRef:ref(body.evidenceRef) };
  }
  if (body?.entryType === "expense") {
    exactFields(body,["entryType","expenseId","state","currency","amountAtomic","occurredAt","bucket","restrictionRef","evidenceRef"]);
    if (!UUID.test(body.expenseId || "") || !["committed","paid","cancelled"].includes(body.state) ||
        !Object.hasOwn(CURRENCIES,body.currency) || typeof body.amountAtomic !== "string" ||
        !/^[1-9][0-9]{0,29}$/.test(body.amountAtomic) ||
        typeof body.occurredAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(body.occurredAt) ||
        !Number.isFinite(Date.parse(body.occurredAt)) || new Date(body.occurredAt).toISOString() !== body.occurredAt) reject(400,"invalid_expense");
    return { entryType:"expense",subjectId:body.expenseId.toLowerCase(),state:body.state,currency:body.currency,
      amountAtomic:body.amountAtomic,occurredAt:body.occurredAt,...bucket(body),evidenceRef:ref(body.evidenceRef) };
  }
  reject(400,"invalid_entry_type");
}
export async function appendAccountingEntry(db, merchantId, key, body) {
  if (!KEY.test(key || "")) reject(400,"valid_idempotency_key_required");
  const entry = validateAccountingEntry(body), payload = JSON.stringify(entry);
  const existing = await db.prepare("SELECT id,payload,created_at FROM ajopeso_accounting_entries WHERE merchant_id=? AND idempotency_key=?").bind(merchantId,key).first();
  if (existing) {
    if (existing.payload !== payload) reject(409,"idempotency_key_reused");
    return { id:existing.id, createdAt:existing.created_at, ...entry, replayed:true };
  }
  if (entry.entryType === "receipt") {
    const order = await db.prepare("SELECT id FROM ajopeso_orders WHERE id=? AND merchant_id=? AND status='confirmed' AND transaction_hash IS NOT NULL").bind(entry.subjectId,merchantId).first();
    if (!order) reject(404,"confirmed_order_not_found");
  } else {
    const previous = await db.prepare("SELECT payload FROM ajopeso_accounting_entries WHERE merchant_id=? AND entry_type='expense' AND subject_id=? ORDER BY rowid DESC LIMIT 1").bind(merchantId,entry.subjectId).first();
    if (previous) {
      const old = JSON.parse(previous.payload);
      if (old.state !== "committed" || old.currency !== entry.currency || old.amountAtomic !== entry.amountAtomic ||
          old.bucket !== entry.bucket || old.restrictionRef !== entry.restrictionRef) reject(409,"expense_transition_invalid");
    } else if (entry.state === "cancelled") reject(409,"expense_transition_invalid");
  }
  const id=crypto.randomUUID(), createdAt=new Date().toISOString();
  const sql = "INSERT OR IGNORE INTO ajopeso_accounting_entries (id,merchant_id,subject_id,entry_type,idempotency_key,payload,created_at) SELECT ?,?,?,?,?,?,? WHERE ? <> 'expense' OR (NOT EXISTS (SELECT 1 FROM ajopeso_accounting_entries WHERE merchant_id=? AND entry_type='expense' AND subject_id=?) AND ? <> 'cancelled') OR (SELECT json_extract(payload,'$.state')='committed' AND json_extract(payload,'$.currency')=? AND json_extract(payload,'$.amountAtomic')=? AND json_extract(payload,'$.bucket')=? AND json_extract(payload,'$.restrictionRef') IS ? FROM ajopeso_accounting_entries WHERE merchant_id=? AND entry_type='expense' AND subject_id=? ORDER BY rowid DESC LIMIT 1)";
  const result = await db.prepare(sql).bind(id,merchantId,entry.subjectId,entry.entryType,key,payload,createdAt,entry.entryType,
    merchantId,entry.subjectId,entry.state||"",entry.currency||"",entry.amountAtomic||"",entry.bucket,entry.restrictionRef,
    merchantId,entry.subjectId).run();
  if (Number(result?.meta?.changes) !== 1) {
    const race = await db.prepare("SELECT id,payload,created_at FROM ajopeso_accounting_entries WHERE merchant_id=? AND idempotency_key=?").bind(merchantId,key).first();
    if (!race) reject(409,"expense_transition_invalid");
    if (race.payload !== payload) reject(409,"idempotency_key_reused");
    return {id:race.id,createdAt:race.created_at,...entry,replayed:true};
  }
  return { id,createdAt,...entry,replayed:false };
}
export async function accountingReport(db, merchantId) {
  const cap=5000;
  const [orders, expenses] = await Promise.all([
    db.prepare("SELECT o.id,o.amount_atomic,o.transaction_hash,o.confirmed_at,o.payer_address,o.recipient,o.chain_id,o.token_address,r.transaction_hash AS refund_hash,r.status AS refund_status,(SELECT payload FROM ajopeso_accounting_entries a WHERE a.merchant_id=o.merchant_id AND a.entry_type='receipt' AND a.subject_id=o.id ORDER BY a.rowid DESC LIMIT 1) AS classification FROM ajopeso_orders o LEFT JOIN ajopeso_refund_requests r ON r.order_id=o.id WHERE o.merchant_id=? AND o.status='confirmed' ORDER BY o.confirmed_at,o.id LIMIT ?").bind(merchantId,cap+1).all(),
    db.prepare("SELECT a.payload,a.created_at FROM ajopeso_accounting_entries a WHERE a.merchant_id=? AND a.entry_type='expense' AND a.rowid=(SELECT MAX(b.rowid) FROM ajopeso_accounting_entries b WHERE b.merchant_id=a.merchant_id AND b.entry_type=a.entry_type AND b.subject_id=a.subject_id) ORDER BY a.rowid LIMIT ?").bind(merchantId,cap+1).all()
  ]);
  const truncated=orders.results.length>cap || expenses.results.length>cap;
  const receipts=orders.results.slice(0,cap).map(o=>({ orderId:o.id,amountAtomic:o.amount_atomic,transactionHash:o.transaction_hash,
    confirmedAt:o.confirmed_at,payer:o.payer_address,recipient:o.recipient,chainId:o.chain_id,tokenAddress:o.token_address,refundHash:o.refund_status==="confirmed"?o.refund_hash:null,
    classification:o.classification?JSON.parse(o.classification):null }));
  const costs=expenses.results.slice(0,cap).map(e=>({...JSON.parse(e.payload),recordedAt:e.created_at}));
  const totals={unclassifiedUSDC:"0",internalUSDC:"0",externalGeneralUSDC:"0",externalRestrictedUSDC:"0",
    refundedExternalGeneralUSDC:"0",refundedExternalRestrictedUSDC:"0",paidCosts:{},committedCosts:{}};
  const add=(key,n)=>{totals[key]=(BigInt(totals[key])+n).toString()};
  for(const r of receipts) {
    const n=BigInt(r.amountAtomic), c=r.classification;
    if(!c) add("unclassifiedUSDC",n);
    else if(c.kind==="internal_validation") add("internalUSDC",n);
    else {
      const suffix=c.bucket==="restricted"?"RestrictedUSDC":"GeneralUSDC";
      add("external"+suffix,n);
      if(r.refundHash) add("refundedExternal"+suffix,n);
    }
  }
  for(const e of costs) if(e.state!=="cancelled") {
    const group=e.state==="paid"?totals.paidCosts:totals.committedCosts;
    const k=e.currency+":"+e.bucket+(e.restrictionRef?":"+e.restrictionRef:"");
    group[k]=(BigInt(group[k]||"0")+BigInt(e.amountAtomic)).toString();
  }
  const cost = (group,bucket) => Object.entries(group).filter(([k])=>k.startsWith("USDC:"+bucket)).reduce((n,[,v])=>n+BigInt(v),0n);
  totals.netAvailableUSDC={
    general:(BigInt(totals.externalGeneralUSDC)-BigInt(totals.refundedExternalGeneralUSDC)-cost(totals.paidCosts,"general")-cost(totals.committedCosts,"general")).toString(),
    restricted:(BigInt(totals.externalRestrictedUSDC)-BigInt(totals.refundedExternalRestrictedUSDC)-cost(totals.paidCosts,"restricted")-cost(totals.committedCosts,"restricted")).toString()
  };
  return {chainId:8453,asset:"USDC",decimals:6,classificationBasis:"merchant_attestation",truncated,
    totals:truncated?null:totals,receipts,costs,
    note:"Atomic amounts by currency. External classification requires operator evidence. Costs and restrictions are recorded separately; totals are not wallet balances."};
}
