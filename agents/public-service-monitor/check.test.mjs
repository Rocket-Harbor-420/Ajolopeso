import assert from "node:assert/strict";
import test from "node:test";
import { checkPublicService, expectations } from "./check.mjs";

test("checks both public endpoints without following redirects", async () => {
  const calls = [];
  const report = await checkPublicService(async (url, options) => {
    calls.push({ url, options });
    return Response.json(expectations[new URL(url).pathname]);
  });
  assert.equal(report.ok, true);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(({ options }) => options.method === "GET" && options.redirect === "error"));
});

test("unexpected production state is surfaced", async () => {
  const report = await checkPublicService(async url => {
    const data = { ...expectations[new URL(url).pathname], tokenContract: "deployed" };
    return Response.json(data);
  });
  assert.equal(report.ok, false);
  assert.ok(report.results.every(result => result.issues.includes("Unexpected or missing tokenContract")));
});

test("rejects a different production chain, coordinator or launch transaction", async () => {
  for (const override of [{ chainId: 1 }, { coordinator: "0x0000000000000000000000000000000000000001" },
    { creationTransaction: "0x00" }]) {
    const report = await checkPublicService(async url => {
      const expected = expectations[new URL(url).pathname];
      const data = expected.productionDeployment
        ? { ...expected, productionDeployment: { ...expected.productionDeployment, ...override } } : expected;
      return Response.json(data);
    });
    assert.equal(report.ok, false);
    assert.ok(report.results[1].issues.includes("Unexpected or missing productionDeployment"));
  }
});

test("flags an advertised token address before issuance is verified", async () => {
  const report = await checkPublicService(async url => {
    const expected = expectations[new URL(url).pathname];
    return Response.json(expected.proposedLaunch
      ? { ...expected, proposedLaunch: { ...expected.proposedLaunch, contractAddress: "0x0000000000000000000000000000000000000001" } }
      : expected);
  });
  assert.equal(report.ok, false);
  assert.ok(report.results[1].issues.includes("Unexpected or missing proposedLaunch"));
});

test("network errors and malformed responses fail closed without logging response bodies", async () => {
  let count = 0;
  const report = await checkPublicService(async () => {
    if (count++ === 0) throw new Error("network failure");
    return new Response("sensitive invalid response");
  });
  assert.equal(report.ok, false);
  assert.equal(report.results.length, 2);
  assert.ok(!JSON.stringify(report).includes("sensitive"));
});
