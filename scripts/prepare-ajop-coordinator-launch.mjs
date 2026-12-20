import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { encodeFunctionData, getAddress, keccak256, parseAbi, zeroAddress } from "viem";

const abi = parseAbi([
  "function launch((address operatorRecipient,address teamBeneficiary,address lpRecipient,address saleOwner,uint64 votingSeconds,uint64 executionDelaySeconds,uint16 quorumBps) config)"
]);
const fields = ["operatorRecipient", "teamBeneficiary", "lpRecipient", "saleOwner",
  "votingSeconds", "executionDelaySeconds", "quorumBps"];

// Encodes a review-only call. It never signs, broadcasts, or infers missing roles.
// The coordinator must be deployed and verified independently before any signature.
export function prepareCoordinatorLaunch(coordinator, config) {
  const address = (value, name) => {
    if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) throw Error("Missing or invalid " + name + ".");
    const parsed = getAddress(value);
    if (parsed === zeroAddress) throw Error("Zero address for " + name + ".");
    return parsed;
  };
  const target = address(coordinator, "coordinator");
  if (!config || typeof config !== "object" || Array.isArray(config) ||
      Object.keys(config).some(key => !fields.includes(key))) throw Error("Unexpected configuration.");
  const roles = Object.fromEntries(fields.slice(0, 4).map(key => [key, address(config[key], key)]));
  if (Object.values(roles).includes(target)) throw Error("A beneficiary or owner cannot be the coordinator.");
  const integer = (value, name, max) => {
    if (!Number.isSafeInteger(value) || value <= 0 || value > max) throw Error("Missing or invalid " + name + ".");
    return value;
  };
  const votingSeconds = integer(config.votingSeconds, "votingSeconds", 365 * 86400);
  const executionDelaySeconds = integer(config.executionDelaySeconds, "executionDelaySeconds", 365 * 86400);
  const quorumBps = config.quorumBps === 0 ? 0 : integer(config.quorumBps, "quorumBps", 10000);
  if (votingSeconds + executionDelaySeconds + 30 * 86400 >= 365 * 86400) throw Error("Invalid governance duration.");
  const data = encodeFunctionData({ abi, functionName: "launch", args: [{ ...roles,
    votingSeconds: BigInt(votingSeconds), executionDelaySeconds: BigInt(executionDelaySeconds), quorumBps }] });
  return { kind: "unsigned-coordinator-launch-call", chainId: 8453, to: target, value: "0x0", data,
    dataKeccak256: keccak256(data), signed: false, broadcast: false,
    requires: ["Verify deployed coordinator bytecode and operator", "Simulate and quote live gas",
      "Resolve liquidity inventory before opening sales", "Operator signs on hardware wallet"] };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [coordinator, file] = process.argv.slice(2);
  if (!coordinator || !file) throw Error("Provide coordinator public address and launch decisions JSON.");
  const decision = JSON.parse(readFileSync(file, "utf8"));
  console.log(JSON.stringify(prepareCoordinatorLaunch(coordinator, decision.launchConfig), null, 2));
}
