// Bounded, resumable reconciliation of finalized router events. No signing or transfers.
const PAID = "0x787fcac3b50ab9534e1ef2e289dfa2a75eb9481de9f9061d4773232074751582";
const hash = v => typeof v === "string" && /^0x[0-9a-f]{64}$/i.test(v);
const qty = v => {
  if (typeof v !== "string" || !/^0x[0-9a-f]+$/i.test(v)) throw Error("invalid_scan_quantity");
  return BigInt(v);
};
const lower = v => String(v || "").toLowerCase();
const hex = v => "0x" + v.toString(16);

export function routerScanConfig(env) {
  const address = lower(env.BASE_INVOICE_ROUTER_ADDRESS), runtimeSha256 = lower(env.BASE_INVOICE_ROUTER_RUNTIME_SHA256);
  const start = env.BASE_INVOICE_ROUTER_SCAN_FROM_BLOCK;
  if (!/^0x[0-9a-f]{40}$/.test(address) || /^0x0{40}$/.test(address) || !/^[0-9a-f]{64}$/.test(runtimeSha256) ||
      typeof start !== "string" || !/^[1-9][0-9]{0,14}$/.test(start)) return null;
  return { address, runtimeSha256, start, key: address + ":" + runtimeSha256 };
}

export async function initializeRouterScan(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS ajopeso_router_scan (
      router_key TEXT PRIMARY KEY, next_block TEXT NOT NULL, next_log_index TEXT NOT NULL,
      checked_at TEXT, last_error TEXT, finalized_block TEXT, caught_up_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS ajopeso_router_scan_issues (
      router_key TEXT NOT NULL, transaction_hash TEXT NOT NULL, log_index TEXT NOT NULL,
      order_id TEXT, reason TEXT NOT NULL, created_at TEXT NOT NULL,
      PRIMARY KEY(router_key, transaction_hash, log_index))`),
    db.prepare("CREATE INDEX IF NOT EXISTS ajopeso_router_order_hash ON ajopeso_orders(order_hash, router_address)"),
  ]);
}

export async function routerScanReady(db, env) {
  const config = routerScanConfig(env);
  if (!config) return false;
  try {
    const row = await db.prepare(`SELECT caught_up_at,last_error FROM ajopeso_router_scan WHERE router_key=?
      AND NOT EXISTS (SELECT 1 FROM ajopeso_router_scan_issues i WHERE i.router_key=ajopeso_router_scan.router_key
        AND NOT EXISTS (SELECT 1 FROM ajopeso_router_scan_resolutions r WHERE r.router_key=i.router_key
          AND r.transaction_hash=i.transaction_hash AND r.log_index=i.log_index))`).bind(config.key).first();
    const at = Date.parse(row?.caught_up_at || "");
    return Boolean(row && !row.last_error && Number.isFinite(at) && Date.now() >= at && Date.now() - at < 600000);
  } catch { return false; }
}

// Records an operator's documented disposition only. Never credits or transfers funds.
export async function resolveRouterScanIssue(db, env, { transactionHash, logIndex, evidenceRef }) {
  const config = routerScanConfig(env);
  if (!config || !hash(transactionHash) || typeof logIndex !== "string" || !/^(0|[1-9][0-9]{0,9})$/.test(logIndex)
      || typeof evidenceRef !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/-]{7,127}$/.test(evidenceRef)) return "invalid";
  await initializeRouterScan(db);
  const result = await db.prepare(`INSERT OR IGNORE INTO ajopeso_router_scan_resolutions
    (router_key,transaction_hash,log_index,evidence_ref,resolved_at)
    SELECT router_key,transaction_hash,log_index,?,? FROM ajopeso_router_scan_issues
    WHERE router_key=? AND transaction_hash=? AND log_index=?`)
    .bind(evidenceRef,new Date().toISOString(),config.key,transactionHash.toLowerCase(),logIndex).run();
  return Number(result.meta?.changes || 0) === 1 ? "resolved" : "not_open";
}

export async function claimOrderPayment(db, { transactionHash, orderId, blockNumber, payer, finalizedRecovery = false }) {
  const now = new Date().toISOString();
  const results = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO ajopeso_payment_transaction_claims (transaction_hash, order_id, chain_id, block_number, created_at)
      SELECT ?, id, chain_id, ?, ? FROM ajopeso_orders WHERE id = ? AND status = 'pending'
      AND (expires_at > ? OR submitted_transaction_hash = ? OR (? = 1 AND payment_method = 'base-invoice-router'))
      AND (submitted_transaction_hash IS NULL OR submitted_transaction_hash = ?)
      AND NOT EXISTS (SELECT 1 FROM ajopeso_refund_requests WHERE transaction_hash = ?)`)
      .bind(transactionHash, blockNumber, now, orderId, now, transactionHash, finalizedRecovery ? 1 : 0, transactionHash, transactionHash),
    db.prepare(`UPDATE ajopeso_orders SET status='confirmed', transaction_hash=?, submitted_transaction_hash=?, confirmed_block=?, payer_address=?, confirmed_at=?
      WHERE id=? AND status='pending' AND EXISTS (SELECT 1 FROM ajopeso_payment_transaction_claims WHERE transaction_hash=? AND order_id=?)`)
      .bind(transactionHash, transactionHash, blockNumber, payer, now, orderId, transactionHash, orderId),
    db.prepare(`DELETE FROM ajopeso_payment_transaction_claims WHERE transaction_hash=? AND order_id=?
      AND NOT EXISTS (SELECT 1 FROM ajopeso_orders WHERE id=? AND status='confirmed' AND transaction_hash=?)`)
      .bind(transactionHash, orderId, orderId, transactionHash),
    db.prepare(`INSERT OR IGNORE INTO ajopeso_payment_events (id,order_id,event_type,transaction_hash,created_at)
      SELECT ?,id,'order.confirmed',?,? FROM ajopeso_orders WHERE id=? AND status='confirmed' AND transaction_hash=?`)
      .bind(crypto.randomUUID(), transactionHash, now, orderId, transactionHash),
  ]);
  return Number(results?.[1]?.meta?.changes || 0) === 1;
}

async function rpc(url, method, params, fetchImpl) {
  try {
    const r = await fetchImpl(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const b = await r.json();
    if (!r.ok || b.id !== 1 || b.error || !Object.hasOwn(b, "result")) throw Error();
    return b.result;
  } catch { throw Error("router_scan_rpc_unavailable"); }
}

function normalizedLogs(logs, address, from, to) {
  if (!Array.isArray(logs) || logs.length > 5000) throw Error("router_scan_invalid_logs");
  return logs.map(l => {
    if (l.removed || lower(l.address) !== address || l.topics?.length !== 4 || lower(l.topics[0]) !== PAID ||
        !hash(l.topics[1]) || !hash(l.transactionHash) || !hash(l.blockHash)) throw Error("router_scan_invalid_log");
    const block = qty(l.blockNumber), index = qty(l.logIndex);
    if (block < from || block > to) throw Error("router_scan_log_out_of_range");
    return { block: block.toString(), index: index.toString(), tx: lower(l.transactionHash),
      blockHash: lower(l.blockHash), invoice: lower(l.topics[1]), topics: l.topics.map(lower), data: lower(l.data) };
  }).sort((a,b) => BigInt(a.block) < BigInt(b.block) ? -1 : BigInt(a.block) > BigInt(b.block) ? 1 :
    BigInt(a.index) < BigInt(b.index) ? -1 : BigInt(a.index) > BigInt(b.index) ? 1 : 0);
}

// One matching event per invocation keeps RPC work bounded. Cursor updates use CAS.
export async function reconcileRouterEvents({ db, env, urls, fetchImpl = fetch, mapOrder, verifySettlement }) {
  const config = routerScanConfig(env);
  if (!config) return { state: "not_configured" };
  if (!Array.isArray(urls) || urls.length !== 2 || urls.some(u => new URL(u).protocol !== "https:") ||
      new Set(urls.map(u => new URL(u).origin)).size !== 2) throw Error("router_scan_invalid_providers");
  await initializeRouterScan(db);
  await db.prepare("INSERT OR IGNORE INTO ajopeso_router_scan (router_key,next_block,next_log_index) VALUES (?,?,'0')")
    .bind(config.key, config.start).run();
  const cursor = await db.prepare("SELECT * FROM ajopeso_router_scan WHERE router_key=?").bind(config.key).first();
  if (!cursor || !/^\d+$/.test(cursor.next_block) || !/^\d+$/.test(cursor.next_log_index)) throw Error("router_scan_invalid_cursor");
  const from = BigInt(cursor.next_block), index = BigInt(cursor.next_log_index);
  try {
  const heads = await Promise.all(urls.map(async u => {
    const [chain, head] = await Promise.all([rpc(u,"eth_chainId",[],fetchImpl), rpc(u,"eth_getBlockByNumber",["finalized",false],fetchImpl)]);
    if (qty(chain) !== 8453n || !hash(head?.hash)) throw Error("router_scan_chain_mismatch");
    return qty(head.number);
  }));
  const final = heads[0] < heads[1] ? heads[0] : heads[1];
  const advance = async (block, logIndex) => {
    const now = new Date().toISOString();
    const r = await db.prepare(`UPDATE ajopeso_router_scan SET next_block=?,next_log_index=?,checked_at=?,last_error=NULL,finalized_block=?,caught_up_at=?
      WHERE router_key=? AND next_block=? AND next_log_index=?`).bind(block.toString(),logIndex.toString(),now,final.toString(),block > final ? now : null,
        config.key,cursor.next_block,cursor.next_log_index).run();
    return Number(r.meta?.changes || 0) === 1;
  };
    if (from > final) {
      if (from !== final + 1n || index !== 0n) throw Error("router_scan_future_cursor");
      await advance(from,index); return { state: "caught_up", nextBlock: from.toString() };
    }
    const to = from + 255n < final ? from + 255n : final;
    const results = await Promise.all(urls.map(async u => {
      const [block, logs] = await Promise.all([rpc(u,"eth_getBlockByNumber",[hex(to),false],fetchImpl),
        rpc(u,"eth_getLogs",[{ address: config.address, fromBlock: hex(from), toBlock: hex(to), topics: [PAID] }],fetchImpl)]);
      if (!hash(block?.hash) || qty(block.number) !== to) throw Error("router_scan_invalid_block");
      return { blockHash: lower(block.hash), logs: normalizedLogs(logs,config.address,from,to) };
    }));
    if (JSON.stringify(results[0]) !== JSON.stringify(results[1])) throw Error("router_scan_rpc_disagreement");
    const log = results[0].logs.find(l => BigInt(l.block) > from || BigInt(l.index) >= index);
    if (!log) { await advance(to + 1n,0n); return { state: "scanned", nextBlock: (to+1n).toString() }; }
    const row = await db.prepare("SELECT * FROM ajopeso_orders WHERE order_hash=? AND router_address=? AND payment_method='base-invoice-router'")
      .bind(log.invoice,config.address).first();
    const issue = async reason => db.prepare(`INSERT OR IGNORE INTO ajopeso_router_scan_issues
      (router_key,transaction_hash,log_index,order_id,reason,created_at) VALUES (?,?,?,?,?,?)`)
      .bind(config.key,log.tx,log.index,row?.id || null,reason,new Date().toISOString()).run();
    if (!row) await issue("unknown_invoice");
    else if (row.router_runtime_sha256 !== config.runtimeSha256) await issue("runtime_pin_mismatch");
    else if (row.status === "confirmed" && lower(row.transaction_hash) === log.tx) { /* already reconciled */ }
    else {
      const order = mapOrder(row);
      const result = await verifySettlement({ order, config: { address: config.address, treasury: order.recipient, runtimeSha256: config.runtimeSha256 },
        urls, transactionHash: log.tx, fetchImpl, minConfirmations: Math.max(2, Number(env.MIN_CONFIRMATIONS) || 2),
        claimTxHash: async proof => {
          if (row.status === "pending" && await claimOrderPayment(db,{ ...proof, finalizedRecovery: true })) return true;
          await issue("order_state_conflict");
          return true; // Verified on chain, but requires manual review; no credit was made.
        } });
      if (result.state !== "confirmed") throw Error("router_scan_not_finalized");
    }
    await advance(BigInt(log.block),BigInt(log.index)+1n);
    return { state: "processed", transactionHash: log.tx };
  } catch (error) {
    await db.prepare("UPDATE ajopeso_router_scan SET checked_at=?,last_error=? WHERE router_key=?")
      .bind(new Date().toISOString(),/^[a-z_]{1,80}$/.test(error.message || "") ? error.message : "router_scan_failed",config.key).run();
    throw error;
  }
}
