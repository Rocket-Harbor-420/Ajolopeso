import test from "node:test";
import assert from "node:assert/strict";
import { validateHyperdriveConfiguration, verifyHyperdriveFresh } from "./verify-hyperdrive-fresh.mjs";

const id = "a".repeat(32);
const config = { hyperdrive: [{ binding: "HYPERDRIVE", id }] };
const accountId = "b".repeat(32);
const apiToken = "test-token";

test("rejects placeholders, missing or duplicate bindings", () => {
  for (const candidate of [{}, { hyperdrive: [{ binding: "HYPERDRIVE", id: "placeholder" }] }, { hyperdrive: [...config.hyperdrive, ...config.hyperdrive] }]) {
    assert.throws(() => validateHyperdriveConfiguration(candidate));
  }
});

test("checks the exact bound configuration without exposing its origin", async () => {
  const result = await verifyHyperdriveFresh({ config, accountId, apiToken, fetchImpl: async (url, options) => {
    assert.ok(url.endsWith(`/hyperdrive/configs/${id}`));
    assert.equal(options.headers.Authorization, `Bearer ${apiToken}`);
    return Response.json({ success: true, result: { id, caching: { disabled: true }, origin: { password: "must-not-return" } } });
  } });
  assert.deepEqual(result, { id, cachingDisabled: true });
});

test("rejects enabled caching, missing settings, wrong ID and API failures", async () => {
  for (const body of [
    { success: true, result: { id, caching: { disabled: false } } },
    { success: true, result: { id } },
    { success: true, result: { id: "c".repeat(32), caching: { disabled: true } } },
    { success: false },
  ]) {
    await assert.rejects(verifyHyperdriveFresh({ config, accountId, apiToken, fetchImpl: async () => Response.json(body) }));
  }
  await assert.rejects(verifyHyperdriveFresh({ config, accountId, apiToken, fetchImpl: async () => new Response("", { status: 403 }) }));
});
