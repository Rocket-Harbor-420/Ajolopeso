import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createOrGetReferenceEntitlement } from "../server/reference-store-fulfillment.js";

const schema = await readFile(new URL("../schema/reference-store.sql", import.meta.url), "utf8");
const db = await PGlite.create();
try {
  await db.exec(schema);
  const grant = {
    id: "00000000-0000-4000-8000-000000000001",
    merchantId: "00000000-0000-4000-8000-000000000002",
    orderId: "00000000-0000-4000-8000-000000000003",
    transactionHash: `0x${"ab".repeat(32)}`,
    status: "confirmed",
  };

  await assert.rejects(
    createOrGetReferenceEntitlement(db, { grant: { ...grant, status: "pending" }, sku: "evm-kit-v1" }),
    { code: "invalid_fulfillment_grant" },
  );

  const [first, concurrentRetry] = await Promise.all([
    createOrGetReferenceEntitlement(db, { grant, sku: "evm-kit-v1" }),
    createOrGetReferenceEntitlement(db, { grant, sku: "evm-kit-v1" }),
  ]);
  assert.equal(first.entitlement.id, concurrentRetry.entitlement.id);
  assert.equal([first, concurrentRetry].filter((item) => !item.replayed).length, 1);
  assert.equal([first, concurrentRetry].filter((item) => item.replayed).length, 1);

  const recovered = await PGlite.create({ loadDataDir: await db.dumpDataDir() });
  try {
    const replayAfterRestart = await createOrGetReferenceEntitlement(recovered, { grant, sku: "evm-kit-v1" });
    assert.equal(replayAfterRestart.replayed, true);
    assert.equal(replayAfterRestart.entitlement.id, first.entitlement.id);
    await assert.rejects(
      createOrGetReferenceEntitlement(recovered, { grant, sku: "different-kit" }),
      { code: "fulfillment_entitlement_conflict" },
    );

    const duplicateOrderGrant = {
      ...grant,
      id: "00000000-0000-4000-8000-000000000004",
      transactionHash: `0x${"cd".repeat(32)}`,
    };
    await assert.rejects(
      createOrGetReferenceEntitlement(recovered, { grant: duplicateOrderGrant, sku: "evm-kit-v1" }),
      { code: "fulfillment_entitlement_conflict" },
    );

    const { rows } = await recovered.query("SELECT count(*)::int AS count FROM reference_store.digital_entitlements");
    assert.equal(rows[0].count, 1);
  } finally {
    await recovered.close();
  }

  console.log("Concurrent grant retries and post-restore retries returned one digital entitlement; altered SKU and duplicate order grant rejected.");
} finally {
  await db.close();
}
