import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { CHECKOUT_HTML } from "../cloudflare/merchant-api-base-usdc/src/checkout.js";

// Isolated local browser smoke test. No real wallet, credentials, or network payments.
const executable = process.env.CHROME_BIN;
if (!executable) throw Error("Set CHROME_BIN to an installed Chromium executable.");
const recipient = "0x" + "33".repeat(20), payer = "0x" + "22".repeat(20);
const hash = "0x" + "55".repeat(32);
const expiresAt = new Date(Date.now()+600000).toISOString();
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname.startsWith("/pay/")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(CHECKOUT_HTML);
  }
  const match = /^\/v1\/public\/orders\/([0-9a-f-]{36})(\/transactions)?$/.exec(url.pathname);
  if (match) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(match[2] ? { state: "confirmed", transactionHash: hash } : {
      id: match[1], status: "pending", chainId: 8453, recipient, expectedPayer: payer,
      tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", amountAtomic: "10000",
      orderHash: "0x" + "44".repeat(32), expiresAt,
      paymentsPaused: false, submittedTransactionHash: null, transactionHash: null
    }));
  }
  res.writeHead(404); res.end();
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const profile = await mkdtemp(path.join(tmpdir(), "ajolopeso-browser-smoke-"));
const chrome = spawn(executable, ["--headless=new", "--disable-background-networking", "--no-first-run",
  "--no-default-browser-check", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"],
  { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
let socket;
try {
  const wsBrowser = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Browser startup timed out.")), 20000);
    chrome.stderr.on("data", chunk => {
      const match = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    chrome.once("error", reject);
    chrome.once("exit", code => { clearTimeout(timer); reject(Error("Browser exited: " + code)); });
  });
  const debug = new URL(wsBrowser);
  const targets = await (await fetch("http://" + debug.host + "/json/list")).json();
  const page = targets.find(target => target.type === "page");
  if (!page) throw Error("Browser page target missing.");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id); pending.delete(message.id);
    if (message.error) reject(Error(message.error.message)); else resolve(message.result);
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const request = ++id; pending.set(request, { resolve, reject });
    socket.send(JSON.stringify({ id: request, method, params }));
  });
  const evaluate = async expression => {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error("Browser evaluation failed.");
    return result.result.value;
  };
  const waitFor = async expression => {
    for (let attempt = 0; attempt < 100; attempt++) {
      try { if (await evaluate(expression)) return; } catch { /* navigation in progress */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const diagnostic = await evaluate('document.getElementById("message")?.textContent || ""').catch(() => "");
    throw Error("Browser condition timed out: " + expression + " · " + diagnostic);
  };
  await cdp("Page.enable");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__boot = Math.random();
    window.ethereum = { async request({method,params}) {
      if(method==="eth_requestAccounts"||method==="eth_accounts")return [${JSON.stringify(payer)}];
      if(method==="eth_chainId")return "0x2105";
      if(method==="eth_getCode")return "0x";
      if(method==="eth_call")return params[0].data.startsWith("0x70a08231")?"0x100000":"0x1";
      if(method==="eth_estimateGas")return "0x5208";
      if(method==="eth_getBalance")return "0x1000000000000000";
      if(method==="eth_getBlockByNumber")return {baseFeePerGas:"0x1"};
      if(method==="eth_maxPriorityFeePerGas")return "0x1";
      if(method==="personal_sign")return "0x" + "11".repeat(65);
      if(method==="eth_sendTransaction"){
        const key="smoke-sends:"+location.pathname;
        localStorage.setItem(key,String(Number(localStorage.getItem(key)||0)+1));
        if(location.search==="?unknown")throw Error("unknown wallet outcome");
        return ${JSON.stringify(hash)};
      }
      throw Error("Unexpected wallet method: "+method);
    }};
  ` });
  for (const [index, mode] of ["confirmed", "unknown"].entries()) {
    await cdp("Emulation.setDeviceMetricsOverride", { width: index ? 390 : 1280, height: index ? 844 : 800,
      deviceScaleFactor: 1, mobile: Boolean(index) });
    const orderId = "123e4567-e89b-42d3-a456-42661417400" + index;
    await cdp("Page.navigate", { url: origin + "/pay/" + orderId + (index ? "?unknown" : "") + "#t=local-test" });
    await waitFor('document.getElementById("pay") && !document.getElementById("pay").disabled');
    await evaluate('document.getElementById("pay").click()');
    await waitFor('localStorage.getItem("smoke-sends:"+location.pathname)==="1"');
    await waitFor('document.getElementById("pay").disabled');
    const boot = await evaluate("window.__boot");
    await cdp("Page.reload");
    await waitFor("window.__boot && window.__boot !== " + JSON.stringify(boot));
    await waitFor('document.getElementById("message") && document.getElementById("message").textContent.length>0');
    assert.equal(await evaluate('document.getElementById("pay").disabled'), true);
    assert.equal(await evaluate('localStorage.getItem("smoke-sends:"+location.pathname)'), "1");
    if (mode === "unknown") assert.match(await evaluate('document.getElementById("message").textContent'), /incierto/);
    else assert.equal(await evaluate('document.getElementById("tx").value'), hash);
    console.log(mode + ": reload prevented a second payment at " + (index ? "390" : "1280") + "px");
  }
  // Exercise the actual browser lock across two same-origin tabs, independently
  // of the fake wallet. The local server cannot send a real transaction.
  const lockUrl = origin + "/pay/123e4567-e89b-42d3-a456-426614174099#t=local-test";
  await cdp("Page.navigate", { url: lockUrl });
  await waitFor('typeof recovery === "object" && location.pathname.endsWith("174099")');
  await evaluate('window.__held = recovery.exclusive(navigator.locks,()=>new Promise(resolve=>window.__release=resolve)); true');
  await waitFor('typeof window.__release === "function"');
  const target = await cdp("Target.createTarget", { url: lockUrl });
  let second;
  try {
    const pages = await (await fetch("http://" + debug.host + "/json/list")).json();
    const other = pages.find(page => page.id === target.targetId);
    if (!other) throw Error("Second tab not found.");
    second = new WebSocket(other.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { second.addEventListener("open", resolve, { once: true }); second.addEventListener("error", reject, { once: true }); });
    let sequence = 0;
    const requests = new Map();
    second.addEventListener("message", event => {
      const message = JSON.parse(event.data), request = requests.get(message.id);
      if (!request) return;
      requests.delete(message.id);
      if (message.error) request.reject(Error(message.error.message)); else request.resolve(message.result);
    });
    const evaluateSecond = expression => new Promise((resolve, reject) => {
      const id = ++sequence; requests.set(id, { resolve: result => resolve(result.result.value), reject });
      second.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      ready = await evaluateSecond('typeof recovery === "object"');
      if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(ready, true);
    const check = 'recovery.exclusive(navigator.locks,()=>true).then(()=>false,e=>/otro pago/.test(e.message))';
    assert.equal(await evaluateSecond(check), true, "second tab must not start a competing wallet flow");
    await evaluate('window.__release(); true');
    await evaluate('window.__held');
    assert.equal(await evaluateSecond('recovery.exclusive(navigator.locks,()=>true)'), true, "lock is released");
    console.log("two tabs: competing payment blocked and lock released");
  } finally {
    second?.close();
    await cdp("Target.closeTarget", { targetId: target.targetId });
  }
} finally {
  socket?.close();
  chrome.kill();
  await new Promise(resolve => server.close(resolve));
  const absolute = path.resolve(profile);
  if (path.dirname(absolute) !== path.resolve(tmpdir()) || !path.basename(absolute).startsWith("ajolopeso-browser-smoke-")) {
    throw Error("Unexpected temporary profile path.");
  }
  // Chromium may briefly retain handles after exiting on Windows.
  await rm(absolute, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {});
}
