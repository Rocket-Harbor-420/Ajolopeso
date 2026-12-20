import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reviewedRoutePins, assertReviewedRoute } from "./prepare-ajop-usdt-adapter.mjs";

const evidence = JSON.parse(await readFile(new URL("../docs/launch/base-usdt-route-review-2026-12-20.json", import.meta.url)));
const config = {
  operatorReviewedRoute: true, usdt: evidence.route.usdt, router: evidence.route.router,
  usdtRuntimeKeccak256: evidence.usdtCode, usdcRuntimeKeccak256: evidence.usdcCode,
  routerRuntimeKeccak256: evidence.routerCode, factoryRuntimeKeccak256: evidence.factoryCode,
  pairRuntimeKeccak256: evidence.pairCode, factory: evidence.factory, pair: evidence.pair,
};

test("requires explicit review and complete pins, and rejects changes to any route component", () => {
  const pins = reviewedRoutePins(config);
  assert.doesNotThrow(() => assertReviewedRoute(pins, evidence));
  assert.throws(() => reviewedRoutePins({ ...config, operatorReviewedRoute: false }));
  assert.throws(() => reviewedRoutePins({ ...config, usdtRuntimeKeccak256: undefined }));
  for (const key of Object.keys(pins)) {
    assert.throws(() => assertReviewedRoute(pins, { ...evidence, [key]: "0x00" }), /changed/);
  }
});
