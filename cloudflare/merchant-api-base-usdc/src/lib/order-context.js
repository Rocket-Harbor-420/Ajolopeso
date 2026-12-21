export async function initializeOrderContext(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS ajopeso_order_context (order_id TEXT PRIMARY KEY REFERENCES ajopeso_orders(id), merchant_name TEXT NOT NULL, description TEXT)").run();
}

export function normalizeOrderDescription(value) {
  if (value == null) return null;
  if (typeof value !== "string" || /[\u0000-\u001f\u007f]/.test(value)) return undefined;
  const description = value.trim();
  return description.length > 0 && description.length <= 160 ? description : undefined;
}
