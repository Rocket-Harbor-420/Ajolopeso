import test from "node:test";
import assert from "node:assert/strict";
import { requestReadOnlyRpc } from "./read-only-rpc.js";

test("read-only RPC bounds requests and never follows redirects or caches", async () => {
  const result = await requestReadOnlyRpc("https://rpc.example/?key=test", "eth_chainId", [], async (_url, init) => {
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(JSON.parse(init.body).method, "eth_chainId");
    return Response.json({ jsonrpc: "2.0", id: 1, result: "0x2105" });
  });
  assert.equal(result, "0x2105");
});

test("rejects writes, insecure endpoints and embedded credentials before fetching", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; };
  for (const [url, method] of [["http://rpc.example", "eth_chainId"],
    ["https://user:secret@rpc.example", "eth_chainId"], ["https://rpc.example", "eth_sendRawTransaction"]]) {
    await assert.rejects(requestReadOnlyRpc(url, method, [], fetchImpl), /^Error: rpc_configuration_invalid$/);
  }
  assert.equal(calls, 0);
});

test("does not expose provider errors or credentials", async () => {
  await assert.rejects(requestReadOnlyRpc("https://rpc.example/?key=secret", "eth_chainId", [], async () => {
    throw new Error("provider failure at https://rpc.example/?key=secret");
  }), /^Error: rpc_request_failed$/);
  await assert.rejects(requestReadOnlyRpc("https://rpc.example", "eth_chainId", [], async () =>
    Response.json({ error: { message: "secret" } })), /^Error: rpc_request_failed$/);
});
