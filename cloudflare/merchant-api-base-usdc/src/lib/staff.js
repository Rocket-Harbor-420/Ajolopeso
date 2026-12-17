const READ = new Set(["/v1/merchant/orders","/v1/merchant/orders/export.csv","/v1/merchant/orders/export.json",
  "/v1/merchant/refunds","/v1/merchant/accounting","/v1/merchant/webhook-deliveries"]);
export function staffMayAccess(role, method, path) {
  if (role === "owner") return true;
  if (!["viewer","analyst","operator"].includes(role)) return false;
  if (method === "GET" && READ.has(path)) return true;
  if (role === "analyst" && method === "POST" && path === "/v1/merchant/accounting/entries") return true;
  if (role === "operator" && method === "POST" &&
      (path === "/v1/merchant/orders" || path === "/v1/merchant/refunds" ||
       /^\/v1\/merchant\/orders\/[0-9a-f-]{36}\/cancel$/.test(path) ||
       /^\/v1\/merchant\/refunds\/[0-9a-f-]{36}\/verify$/.test(path))) return true;
  return false;
}
function fail(status,code){const e=new Error(code);e.status=status;e.code=code;throw e}
function publicStaff(row) {
  return {id:row.id,label:row.label,role:row.role,createdAt:row.created_at,revokedAt:row.revoked_at||null};
}
export async function listStaff(db, merchantId) {
  const result=await db.prepare("SELECT id,label,role,created_at,revoked_at FROM ajopeso_merchant_staff WHERE merchant_id=? ORDER BY created_at DESC LIMIT 200")
    .bind(merchantId).all();
  return {staff:(result.results||[]).map(publicStaff)};
}
export async function createStaff(db, merchantId, body, randomToken, digest) {
  if (!body || Object.keys(body).some(k=>!["label","role"].includes(k)) ||
      typeof body.label!=="string" || !/^[\p{L}\p{N} ._-]{2,80}$/u.test(body.label.trim()) ||
      !["viewer","analyst","operator"].includes(body.role)) fail(400,"invalid_staff");
  const id=crypto.randomUUID(), key=randomToken(), hash=await digest(key), now=new Date().toISOString();
  const results=await db.batch([
    db.prepare("INSERT INTO ajopeso_merchant_staff (id,merchant_id,label,role,api_key_sha256,created_at) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM ajopeso_merchant_staff WHERE merchant_id=? AND revoked_at IS NULL)<100")
      .bind(id,merchantId,body.label.trim(),body.role,hash,now,merchantId),
    db.prepare("INSERT INTO ajopeso_merchant_staff_audit (id,merchant_id,staff_id,action,created_at) SELECT ?,merchant_id,id,'created',? FROM ajopeso_merchant_staff WHERE id=? AND merchant_id=?")
      .bind(crypto.randomUUID(),now,id,merchantId)
  ]);
  if(Number(results[0]?.meta?.changes)!==1) fail(409,"staff_limit_reached");
  return {staff:{id,label:body.label.trim(),role:body.role,createdAt:now,revokedAt:null},apiKey:key,keyShownOnce:true};
}
export async function changeStaff(db,merchantId,id,action,randomToken,digest) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) fail(400,"invalid_staff_id");
  const now=new Date().toISOString(), key=action==="rotate"?randomToken():null;
  const hash=key?await digest(key):null, auditId=crypto.randomUUID();
  const audit=action==="rotate"
    ?db.prepare("INSERT INTO ajopeso_merchant_staff_audit (id,merchant_id,staff_id,action,created_at) SELECT ?,merchant_id,id,'rotated',? FROM ajopeso_merchant_staff WHERE id=? AND merchant_id=? AND api_key_sha256=? AND revoked_at IS NULL")
       .bind(auditId,now,id,merchantId,hash)
    :db.prepare("INSERT INTO ajopeso_merchant_staff_audit (id,merchant_id,staff_id,action,created_at) SELECT ?,merchant_id,id,'revoked',? FROM ajopeso_merchant_staff WHERE id=? AND merchant_id=? AND revoked_at=?")
       .bind(auditId,now,id,merchantId,now);
  const results=await db.batch([
    action==="rotate"
      ?db.prepare("UPDATE ajopeso_merchant_staff SET api_key_sha256=? WHERE id=? AND merchant_id=? AND revoked_at IS NULL").bind(hash,id,merchantId)
      :db.prepare("UPDATE ajopeso_merchant_staff SET revoked_at=? WHERE id=? AND merchant_id=? AND revoked_at IS NULL").bind(now,id,merchantId),
    audit
  ]);
  if(Number(results[0]?.meta?.changes)!==1) fail(404,"active_staff_not_found");
  if(Number(results[1]?.meta?.changes)!==1) fail(503,"staff_audit_unavailable");
  return key?{id,apiKey:key,keyShownOnce:true,previousKeyRevoked:true}:{id,revoked:true};
}
