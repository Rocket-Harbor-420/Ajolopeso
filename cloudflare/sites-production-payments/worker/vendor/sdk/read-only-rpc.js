const READ_METHODS = new Set([
  "eth_chainId", "eth_getTransactionByHash", "eth_getTransactionReceipt",
  "eth_getBlockByNumber", "eth_blockNumber",
]);

// Never follow redirects carrying provider credentials or wait indefinitely on a provider.
export async function requestReadOnlyRpc(endpoint, method, params, fetchImpl = globalThis.fetch) {
  let url;
  try { url = new URL(endpoint); } catch { throw new Error("rpc_configuration_invalid"); }
  if (url.protocol !== "https:" || url.username || url.password || !READ_METHODS.has(method)) {
    throw new Error("rpc_configuration_invalid");
  }
  try {
    const response = await fetchImpl(endpoint, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    const body = await response.json();
    if (body?.error || !Object.hasOwn(body || {}, "result")) throw new Error();
    return body.result;
  } catch {
    // Provider errors can contain API keys or URLs. Do not propagate their text.
    throw new Error("rpc_request_failed");
  }
}
