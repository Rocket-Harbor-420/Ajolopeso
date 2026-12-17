import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { encodeFunctionData, getAddress, keccak256, parseAbi, stringToHex, zeroAddress } from "viem";

const abi = parseAbi([
  "function propose(address recipient, uint256 amount, bytes32 descriptionHash) returns (uint256)",
  "function castVote(uint256 id, bool support)",
  "function execute(uint256 id)"
]);
function address(value) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{40}$/i.test(value)) throw Error("Invalid address.");
  const result = getAddress(value);
  if (result === zeroAddress) throw Error("Zero address.");
  return result;
}
function keys(value, expected) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !expected.includes(key)) || expected.some(key => !(key in value)))
    throw Error("Unexpected or missing fields.");
}
function positiveId(value) {
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value) || BigInt(value) >= 1n << 256n)
    throw Error("Invalid proposal ID.");
  return BigInt(value);
}
function usdcUnits(value) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)(\.[0-9]{1,6})?$/.test(value))
    throw Error("Use a positive USDC decimal with at most six fractional digits.");
  const [whole, fraction = ""] = value.split(".");
  const amount = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
  if (amount === 0n || amount >= 1n << 256n) throw Error("Invalid USDC amount.");
  return amount;
}

// Offline only. The caller must independently verify the vault and proposal on Base.
export function prepareBudgetAction(input) {
  const fields = input?.action === "propose" ? ["recipient", "usdc", "description"]
    : input?.action === "castVote" ? ["id", "support"] : input?.action === "execute" ? ["id"] : null;
  if (!fields) throw Error("Unknown action.");
  keys(input, ["action", "budgetVault", ...fields]);
  const to = address(input.budgetVault);
  let args, review;
  if (input.action === "propose") {
    const recipient = address(input.recipient);
    if (recipient === to) throw Error("Vault cannot be the recipient.");
    const amount = usdcUnits(input.usdc);
    if (typeof input.description !== "string" || !input.description.trim() || Buffer.byteLength(input.description) > 65536)
      throw Error("Provide the exact public budget description, up to 65536 UTF-8 bytes.");
    const descriptionHash = keccak256(stringToHex(input.description));
    args = [recipient, amount, descriptionHash];
    review = { recipient, usdcBaseUnits: amount.toString(), descriptionHash };
  } else {
    const id = positiveId(input.id);
    if (input.action === "castVote" && typeof input.support !== "boolean") throw Error("Vote must be a boolean.");
    args = input.action === "castVote" ? [id, input.support] : [id];
    review = { id: id.toString(), ...(input.action === "castVote" ? { support: input.support } : {}) };
  }
  return { chainId: 8453, to, value: "0x0", action: input.action,
    data: encodeFunctionData({ abi, functionName: input.action, args }), review, signed: false, broadcast: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (!process.argv[2]) throw Error("Usage: node scripts/prepare-ajop-budget-action.mjs INPUT.json");
    console.log(JSON.stringify(prepareBudgetAction(JSON.parse(await readFile(process.argv[2], "utf8"))), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
