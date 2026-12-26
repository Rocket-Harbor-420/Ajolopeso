function cleanText(value, fallback, maxLength = 80) {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, maxLength) : fallback;
}

function isProvider(value) {
  return Boolean(value && typeof value === "object" && typeof value.request === "function");
}

export async function discoverInjectedWallets({ windowRef = globalThis.window, timeoutMs = 600 } = {}) {
  if (!windowRef || !Number.isFinite(timeoutMs) || timeoutMs < 0 || timeoutMs > 2000) return [];

  const announced = new Map();
  const listener = (event) => {
    const detail = event?.detail;
    if (!isProvider(detail?.provider)) return;
    const id = cleanText(detail.info?.uuid, `eip6963-${announced.size + 1}`, 128);
    if (announced.has(id)) return;
    announced.set(id, {
      id,
      name: cleanText(detail.info?.name, "EVM wallet"),
      provider: detail.provider,
      source: "eip6963",
    });
  };

  if (typeof windowRef.addEventListener === "function" && typeof windowRef.removeEventListener === "function") {
    windowRef.addEventListener("eip6963:announceProvider", listener);
    try {
      const EventCtor = windowRef.Event || globalThis.Event;
      if (typeof windowRef.dispatchEvent === "function" && typeof EventCtor === "function") {
        windowRef.dispatchEvent(new EventCtor("eip6963:requestProvider"));
      }
      if (timeoutMs > 0) await new Promise((resolve) => setTimeout(resolve, timeoutMs));
    } finally {
      windowRef.removeEventListener("eip6963:announceProvider", listener);
    }
  }

  if (announced.size > 0) return [...announced.values()];

  const injected = windowRef.ethereum;
  if (!injected || typeof injected !== "object") return [];
  const candidates = Array.isArray(injected.providers) ? injected.providers : (isProvider(injected) ? [injected] : []);
  const fallback = [];
  const seen = new Set();
  for (const provider of candidates) {
    if (!isProvider(provider) || seen.has(provider)) continue;
    seen.add(provider);
    fallback.push({
      id: `injected-${fallback.length + 1}`,
      name: cleanText(provider.name, fallback.length === 0 ? "Injected EVM wallet" : `Injected EVM wallet ${fallback.length + 1}`),
      provider,
      source: "eip1193-fallback",
    });
  }
  return fallback;
}
