// Pass the index.js of an isolated PGlite 0.5.17 installation.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(pathToFileURL(resolve(process.argv[2])).href);
const schema = await readFile(new URL("../schema/merchant-postgres.sql", import.meta.url), "utf8");
const original = await PGlite.create();
let snapshot;
try {
  await original.exec(schema);
  await original.exec(`
    BEGIN;
    INSERT INTO ajolopeso.merchants(id,name,api_key_sha256,chain_id,token_address,recipient)
      VALUES ('demo','Recovery fixture',repeat('0',64),421614,'0x'||repeat('1',40),'0x'||repeat('2',40));
    INSERT INTO ajolopeso.orders(id,merchant_id,status,chain_id,token_address,recipient,
      amount_atomic,order_nonce,order_hash,customer_token_sha256,idempotency_key,request_digest,
      expires_at,submitted_transaction_hash,transaction_hash,confirmed_block,confirmed_at)
      SELECT 'fixture-order',id,'confirmed',chain_id,token_address,recipient,7,1,
        '0x'||repeat('3',64),repeat('4',64),'fixture-recovery-01',repeat('5',64),
        now()+interval '1 hour','0x'||repeat('6',64),'0x'||repeat('6',64),123,now()
      FROM ajolopeso.merchants;
    INSERT INTO ajolopeso.payment_transaction_claims(chain_id,transaction_hash,order_id,block_number)
      SELECT chain_id,transaction_hash,id,confirmed_block FROM ajolopeso.orders;
    INSERT INTO ajolopeso.fulfillment_grants(id,merchant_id,order_id,transaction_hash)
      SELECT '00000000-0000-4000-8000-000000000001',merchant_id,id,transaction_hash FROM ajolopeso.orders;
    COMMIT;
  `);
  snapshot = await original.dumpDataDir();
} finally {
  await original.close();
}

const restored = await PGlite.create({ loadDataDir: snapshot });
try {
  const { rows } = await restored.query(`
    SELECT o.id, o.status, o.amount_atomic::text AS amount, c.block_number::text AS block,
           g.id AS fulfillment_grant_id
    FROM ajolopeso.orders o JOIN ajolopeso.payment_transaction_claims c
      ON (o.id,o.transaction_hash,o.chain_id)=(c.order_id,c.transaction_hash,c.chain_id)
    JOIN ajolopeso.fulfillment_grants g ON g.order_id=o.id AND g.transaction_hash=o.transaction_hash
    JOIN ajolopeso.merchants m ON m.id=o.merchant_id
  `);
  assert.deepEqual(rows, [{id:"fixture-order", status:"confirmed", amount:"7", block:"123", fulfillment_grant_id:"00000000-0000-4000-8000-000000000001"}]);
  await assert.rejects(restored.exec(`
    INSERT INTO ajolopeso.payment_transaction_claims SELECT * FROM ajolopeso.payment_transaction_claims
  `), { code: "23505" });
  await assert.rejects(restored.exec(`
    INSERT INTO ajolopeso.fulfillment_grants(id,merchant_id,order_id,transaction_hash)
    SELECT '00000000-0000-4000-8000-000000000002',merchant_id,id,transaction_hash FROM ajolopeso.orders
  `), { code: "23505" });
  console.log("Restored synthetic merchant, order, payment claim and single fulfillment grant; duplicate payment claim and grant rejected.");
} finally {
  await restored.close();
}
