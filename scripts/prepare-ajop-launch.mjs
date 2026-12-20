import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { encodeDeployData, encodeFunctionData, getAddress, zeroAddress } from "viem";

export const DEVELOPER_UNLOCK_AT = 1798783200n;
// Four USDC subunits at 100 AJOP per USDC, expressed in AJOP base units.
export const MIN_SALE_LOT = 400_000_000_000_000n;

function keys(value, expected, label) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !expected.includes(key))) {
    throw new Error("Invalid fields in " + label + ".");
  }
}

function address(value, label) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) throw new Error("Invalid " + label + ".");
  const result = getAddress(value);
  if (result === zeroAddress) throw new Error("Zero " + label + ".");
  return result;
}

function uint(value, bits, label) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) throw new Error("Invalid " + label + ".");
  const number = BigInt(value);
  if (number === 0n || number >= (1n << BigInt(bits))) throw new Error("Out-of-range " + label + ".");
  return number;
}

/** Prepare public transaction data only. No signing, RPC or broadcast occurs. */
export function prepareAjopLaunch(input, artifact, nowSeconds = BigInt(Math.floor(Date.now() / 1000))) {
  keys(input, ["operator", "factoryAddress", "launch"], "input");
  const operator = address(input.operator, "operator");
  const factoryAddress = input.factoryAddress == null ? null : address(input.factoryAddress, "factoryAddress");
  const c = input.launch;
  keys(c, ["supply", "developer", "developerShareBps", "developerUnlockAt", "liquidityManager", "budgetVault", "stakingBudget", "stakingDuration", "stakingRefundRecipient", "saleOwner", "unsoldRecipient",
    "saleStartsAt", "saleEndsAt", "tierCaps", "ajopPerUsdc", "milestoneThresholds",
    "milestoneBeneficiaries", "otherAllocations"], "launch");
  const supply = uint(c.supply, 256, "supply");
  if (supply !== 42_000_000_000_000n * 10n ** 18n || c.developerShareBps !== 500)
    throw new Error("Supply must match the approved amount and developer share must be 5%.");
  const developerUnlockAt = uint(c.developerUnlockAt, 64, "developer unlock timestamp");
  if (developerUnlockAt !== DEVELOPER_UNLOCK_AT) throw new Error("Developer unlock must match the approved 2027-01-01 date.");
  const developer = address(c.developer, "developer");
  const liquidityManager = address(c.liquidityManager, "liquidityManager");
  const budgetVault = address(c.budgetVault, "budgetVault");
  const stakingBudget = uint(c.stakingBudget, 256, "staking budget");
  const stakingDuration = uint(c.stakingDuration, 64, "staking duration");
  const stakingRefundRecipient = address(c.stakingRefundRecipient, "staking refund recipient");
  if (stakingBudget !== supply / 10n) throw new Error("Staking budget must equal 10% of supply.");
  if (liquidityManager === budgetVault) throw new Error("Proceeds managers must be distinct.");
  const saleOwner = address(c.saleOwner, "saleOwner");
  const unsoldRecipient = address(c.unsoldRecipient, "unsoldRecipient");
  const saleStartsAt = uint(c.saleStartsAt, 64, "saleStartsAt");
  const saleEndsAt = uint(c.saleEndsAt, 64, "saleEndsAt");
  if (saleStartsAt <= nowSeconds || saleEndsAt <= saleStartsAt) throw new Error("Invalid sale window.");
  if (!Array.isArray(c.tierCaps) || c.tierCaps.length < 1 || c.tierCaps.length > 8 ||
      !Array.isArray(c.ajopPerUsdc) || c.ajopPerUsdc.length !== c.tierCaps.length) throw new Error("Invalid tiers.");
  const tierCaps = c.tierCaps.map((v) => uint(v, 256, "tier cap"));
  const ajopPerUsdc = c.ajopPerUsdc.map((v) => uint(v, 256, "tier rate"));
  if (ajopPerUsdc.some(v => v !== 100n)) throw new Error("All sale rates must be 100 AJOP per USDC.");
  if (tierCaps.some(v => v % MIN_SALE_LOT !== 0n)) throw new Error("Each tier cap must be a multiple of the minimum sale lot.");
  const inventory = tierCaps.reduce((sum, v) => sum + v, 0n);
  if (inventory % 4n !== 0n) throw new Error("Sale inventory must be divisible by four.");
  if (!Array.isArray(c.milestoneThresholds) || c.milestoneThresholds.length !== 3 ||
      !Array.isArray(c.milestoneBeneficiaries) || c.milestoneBeneficiaries.length !== 3) throw new Error("Three milestones are required.");
  const milestoneThresholds = c.milestoneThresholds.map((v) => uint(v, 256, "milestone"));
  if (milestoneThresholds.some((v, i) => v > inventory || (i > 0 && v <= milestoneThresholds[i - 1]))) {
    throw new Error("Milestones must increase and fit the sale inventory.");
  }
  const milestoneBeneficiaries = c.milestoneBeneficiaries.map((v) => address(v, "milestone beneficiary"));
  if (!Array.isArray(c.otherAllocations) || c.otherAllocations.length > 16) throw new Error("Invalid allocations.");
  const seen = new Set([developer.toLowerCase()]);
  const otherAllocations = c.otherAllocations.map((item) => {
    keys(item, ["recipient", "amount"], "allocation");
    const recipient = address(item.recipient, "allocation recipient");
    if (seen.has(recipient.toLowerCase())) throw new Error("Duplicate allocation recipient.");
    seen.add(recipient.toLowerCase());
    return { recipient, amount: uint(item.amount, 256, "allocation amount") };
  });
  const allocated = supply / 10000n * BigInt(c.developerShareBps) + supply / 10n * 3n +
    stakingBudget + inventory + inventory / 4n + otherAllocations.reduce((sum, item) => sum + item.amount, 0n);
  if (allocated !== supply) throw new Error("Allocations must equal the full supply.");
  const launch = { supply, developer, developerShareBps: c.developerShareBps, developerUnlockAt, liquidityManager, budgetVault, stakingBudget, stakingDuration, stakingRefundRecipient, saleOwner,
    unsoldRecipient, saleStartsAt, saleEndsAt, tierCaps, ajopPerUsdc, milestoneThresholds,
    milestoneBeneficiaries, otherAllocations };
  const bytecode = "0x" + artifact.contract.evm.bytecode.object;
  const deploymentData = encodeDeployData({ abi: artifact.contract.abi, bytecode, args: [operator] });
  const launchData = encodeFunctionData({ abi: artifact.contract.abi, functionName: "launch", args: [launch] });
  return {
    chainId: 8453, operator, factoryAddress, compiler: artifact.compiler,
    factoryDeployment: { data: deploymentData, value: "0x0" },
    launchCall: { to: factoryAddress, data: launchData, value: "0x0" },
    signed: false, broadcast: false,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error("Provide the path to the public launch configuration JSON.");
    const input = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
    const artifact = JSON.parse(fs.readFileSync("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
    process.stdout.write(JSON.stringify(prepareAjopLaunch(input, artifact), null, 2) + "\n");
  } catch (error) {
    process.stderr.write(String(error.message || "Preparation failed.") + "\n");
    process.exitCode = 1;
  }
}
