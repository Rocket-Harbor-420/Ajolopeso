export function amountToAtomic(display, decimals) {
  const value = display.trim();
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Escribe un importe decimal válido.");
  const [whole, fraction = ""] = value.split(".");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) throw new Error("Los decimales del activo no son válidos.");
  if (fraction.length > decimals) throw new Error(`Este activo admite hasta ${decimals} decimales.`);
  const atomic = BigInt(whole) * (10n ** BigInt(decimals)) + BigInt(fraction.padEnd(decimals, "0") || "0");
  if (atomic <= 0n) throw new Error("El importe debe ser mayor que cero.");
  return atomic.toString();
}

export function startOfUtcDay(value) {
  return value ? `${value}T00:00:00.000Z` : "";
}

export function startOfNextUtcDay(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime())) throw new Error("La fecha de filtro no es válida.");
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString();
}

export function amountToDisplay(amountAtomic, decimals) {
  const amount = BigInt(amountAtomic);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) throw new Error("Los decimales del activo no son válidos.");
  const divisor = 10n ** BigInt(decimals);
  const whole = amount / divisor;
  const fraction = (amount % divisor).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
