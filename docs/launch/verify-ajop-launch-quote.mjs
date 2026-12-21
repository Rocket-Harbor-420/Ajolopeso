import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { keccak256 } from "viem";
import { prepareCoordinatorLaunch } from "../../scripts/prepare-ajop-coordinator-launch.mjs";

// Checks a read-only preflight against the independently supplied decisions.
// This does not authorize spending, sign, broadcast, or refresh chain state.
export function verifyLaunchQuote(quote, decisions, coordinator, now = Date.now()) {
  const same = (a, b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
  const uint = (v, label) => {
    if (typeof v !== "string" || !/^(0|[1-9][0-9]*)$/.test(v)) throw Error("Invalid " + label);
    return BigInt(v);
  };
  const hex = (v, label) => {
    if (typeof v !== "string" || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(v)) throw Error("Invalid " + label);
    return BigInt(v);
  };
  const expected = prepareCoordinatorLaunch(coordinator, decisions.launchConfig);
  const tx = quote?.unsignedTransaction;
  if (quote?.kind !== "read-only-coordinator-launch-preflight" || quote.chainId !== 8453 ||
      quote.signed !== false || quote.broadcast !== false || !tx ||
      !same(quote.coordinator, coordinator) || !same(quote.operator, decisions.coordinatorOperator) ||
      !same(tx.from, decisions.coordinatorOperator) || !same(tx.to, coordinator) ||
      hex(tx.chainId, "chainId") !== 8453n || hex(tx.type, "type") !== 2n ||
      hex(tx.value, "value") !== 0n || !same(tx.data, expected.data) ||
      !same(quote.dataKeccak256, keccak256(tx.data))) throw Error("Launch payload mismatch");
  const allowed = ["type", "chainId", "from", "to", "value", "nonce", "gas", "maxFeePerGas", "maxPriorityFeePerGas", "data"];
  if (Object.keys(tx).some(k => !allowed.includes(k))) throw Error("Unexpected transaction field");
  const observed = Date.parse(quote.observedAt), expires = Date.parse(quote.expiresAt);
  if (!Number.isFinite(observed) || !Number.isFinite(expires) || !Number.isFinite(now) ||
      observed > now || expires <= now || expires <= observed || expires - observed > 300000) throw Error("Quote expired or invalid");
  const nonce = hex(tx.nonce, "nonce"), gas = hex(tx.gas, "gas");
  const fee = hex(tx.maxFeePerGas, "maxFeePerGas"), priority = hex(tx.maxPriorityFeePerGas, "priority");
  const total = uint(quote.estimatedTotalWei, "total"), balance = uint(quote.balanceWei, "balance");
  const shortfall = uint(quote.fundingShortfallWei, "shortfall");
  if (nonce !== uint(quote.nonce, "nonce") || gas === 0n || fee === 0n || priority > fee ||
      total < gas * fee || shortfall !== (total > balance ? total - balance : 0n)) throw Error("Inconsistent fee or nonce");
  return { kind: "verified-unsigned-launch-quote", chainId: 8453, coordinator, operator: tx.from,
    dataKeccak256: expected.dataKeccak256, nonce: nonce.toString(), gas: gas.toString(),
    estimatedTotalWei: total.toString(), fundingShortfallWei: shortfall.toString(),
    expiresAt: quote.expiresAt, signed: false, broadcast: false, spendingAuthorized: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [quotePath, decisionsPath, coordinator] = process.argv.slice(2);
  if (!quotePath || !decisionsPath || !coordinator) throw Error("Provide quote, decisions and coordinator address.");
  console.log(JSON.stringify(verifyLaunchQuote(JSON.parse(readFileSync(quotePath, "utf8")),
    JSON.parse(readFileSync(decisionsPath, "utf8")), coordinator), null, 2));
}
