// Browser-local recovery only. The shared store contains no order access token.
// A requesting marker deliberately survives reloads and ambiguous wallet errors.
export function createCheckoutRecovery({ session, shared, path }) {
  const key = "ajolopeso:checkout:v1:" + path;
  const hashPattern = /^0x[0-9a-fA-F]{64}$/;
  function read() {
    try {
      const raw = shared().getItem(key);
      if (raw === null) return null;
      const state = JSON.parse(raw);
      if (state.phase === "requesting" || (state.phase === "hash" && hashPattern.test(state.hash))) return state;
      return { phase: "unavailable" };
    } catch { return { phase: "unavailable" }; }
  }
  function access(fragmentToken) {
    try {
      if (fragmentToken) session().setItem(key, fragmentToken);
      return { token: fragmentToken || session().getItem(key) || "", cached: true };
    } catch { return { token: fragmentToken || "", cached: false }; }
  }
  function begin() {
    if (read() !== null) throw Error("Revisa la actividad de tu cartera antes de volver a pagar.");
    try {
      shared().setItem(key, JSON.stringify({ phase: "requesting" }));
      if (read()?.phase !== "requesting") throw Error();
    } catch { throw Error("No se pudo guardar el estado de pago en este navegador."); }
  }
  function record(hash) {
    if (!hashPattern.test(hash)) return false;
    try { shared().setItem(key, JSON.stringify({ phase: "hash", hash })); return true; }
    catch { return false; }
  }
  function rejected() {
    try { if (read()?.phase === "requesting") shared().removeItem(key); } catch { /* fail closed */ }
  }
  // Serialize the entire wallet flow across tabs on this origin. A localStorage
  // read followed by a write is not atomic across browser tabs.
  async function exclusive(locks, run) {
    if (!locks?.request) throw Error("Este navegador no permite coordinar pagos de forma segura. Usa un navegador compatible.");
    return await locks.request(key, { ifAvailable: true }, async lock => {
      if (!lock) throw Error("Hay otro pago abierto para esta orden. Revisa la otra pestaña.");
      return await run();
    });
  }
  return { read, access, begin, record, rejected, exclusive, key };
}
