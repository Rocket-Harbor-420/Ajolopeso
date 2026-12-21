import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createReviewServer, isLocalReviewRequest } from "./ajop-ledger-review-server.mjs";
import { prepareCoordinatorLaunch } from "./prepare-ajop-coordinator-launch.mjs";

const decisions = JSON.parse(readFileSync(new URL("../docs/launch/ajop-launch-approved-20261221.json", import.meta.url)));
const evidence = JSON.parse(readFileSync(new URL("../docs/launch/coordinator-finalized-20261220.json", import.meta.url)));

test("only local same-origin review requests are accepted", () => {
  const local = { host: "127.0.0.1:1234", origin: "http://127.0.0.1:1234", "x-ajop-review": "1" };
  assert.equal(isLocalReviewRequest(local, 1234, "POST", "/quote"), true);
  assert.equal(isLocalReviewRequest({ ...local, origin: "https://example.com" }, 1234, "POST", "/quote"), false);
  assert.equal(isLocalReviewRequest({ ...local, host: "attacker.example:1234" }, 1234, "GET", "/"), false);
  assert.equal(isLocalReviewRequest({ ...local, "sec-fetch-site": "cross-site" }, 1234, "GET", "/"), false);
  assert.equal(isLocalReviewRequest({ host: local.host }, 1234, "POST", "/quote"), false);
  assert.equal(isLocalReviewRequest(local, 1234, "POST", "/send"), false);
});

test("review server validates quotes and rejects expired or mismatched payloads", async () => {
  let time = 1700000000000;
  let invalid = false;
  const expected = prepareCoordinatorLaunch(evidence.coordinator, decisions.launchConfig);
  const preflight = async () => ({
    kind: "read-only-coordinator-launch-preflight", chainId: 8453, coordinator: evidence.coordinator,
    operator: decisions.coordinatorOperator, observedAt: new Date(time).toISOString(),
    expiresAt: new Date(time + 300000).toISOString(), nonce: "0", balanceWei: "2",
    estimatedTotalWei: "1", fundingShortfallWei: "0", dataKeccak256: expected.dataKeccak256,
    signed: false, broadcast: false,
    unsignedTransaction: { type: "0x2", chainId: "0x2105", from: decisions.coordinatorOperator,
      to: evidence.coordinator, value: "0x0", nonce: "0x0", gas: "0x1", maxFeePerGas: "0x1",
      maxPriorityFeePerGas: "0x0", data: invalid ? "0x1234" : expected.data }
  });
  const server = createReviewServer({ decisions, evidence, urls: [], preflight, now: () => time });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const post = () => fetch(origin + "/quote", { method: "POST", headers: { origin, "X-Ajop-Review": "1" } });
  try {
    assert.equal((await fetch(origin + "/current")).status, 409);
    const ok = await post();
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).verified.kind, "verified-unsigned-launch-quote");
    time += 300001;
    assert.equal((await fetch(origin + "/current")).status, 409);
    invalid = true;
    assert.equal((await post()).status, 409);
    assert.equal((await fetch(origin + "/current")).status, 409);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
