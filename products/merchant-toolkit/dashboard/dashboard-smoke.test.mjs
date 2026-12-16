import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

test("dashboard shows API/session failures in the visible panel and clears submitted API keys", async () => {
  const previous = {
    window: globalThis.window,
    location: globalThis.location,
    document: globalThis.document,
    fetch: globalThis.fetch,
  };
  const elements = new Map();
  const createElement = (selector) => ({
    value: "",
    textContent: "",
    hidden: selector === "#dashboard",
    disabled: false,
    href: "",
    listeners: new Map(),
    classList: { toggle() {} },
    addEventListener(name, callback) { this.listeners.set(name, callback); },
  });
  globalThis.window = { AJOLOPESO_DASHBOARD_CONFIG: { apiBaseUrl: "http://localhost" } };
  globalThis.location = { origin: "http://localhost", reload() {} };
  globalThis.document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, createElement(selector));
      return elements.get(selector);
    },
  };
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    const status = requests === 1 ? 503 : 401;
    const error = requests === 1 ? "service_unavailable" : "invalid_merchant_api_key";
    return {
      ok: false,
      status,
      headers: { get: () => "application/json" },
      json: async () => ({ error }),
    };
  };

  try {
    const moduleUrl = pathToFileURL(path.resolve("products/merchant-toolkit/dashboard/dashboard.js"));
    moduleUrl.searchParams.set("smoke", String(Date.now()));
    await import(moduleUrl.href);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(
      document.querySelector("#login-message").textContent,
      "No se pudo validar la sesión. Comprueba la conexión con el API e inténtalo de nuevo.",
    );

    document.querySelector("#api-key").value = "invalid-key";
    await document.querySelector("#login-form").listeners.get("submit")({ preventDefault() {} });
    assert.equal(document.querySelector("#login-message").textContent, "invalid_merchant_api_key");
    assert.equal(document.querySelector("#api-key").value, "");
    assert.equal(requests, 2);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});
