import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { encodeDeployData, getAddress, zeroAddress } from "viem";

const address = value => {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) throw Error("Invalid public address.");
  const normalized = getAddress(value);
  if (normalized === zeroAddress) throw Error("Zero address.");
  return normalized;
};
const integer = (value, max) => {
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value) || BigInt(value) > max) throw Error("Invalid governance parameter.");
  return BigInt(value);
};

// Creates unsigned deployment data only. Governance values are in Base blocks.
export function prepareComponents(config, artifacts) {
  const factory = address(config.factory), lpRecipient = address(config.lpRecipient);
  const delay = integer(config.votingDelayBlocks, (1n << 64n) - 1n);
  const period = integer(config.votingPeriodBlocks, (1n << 64n) - 1n);
  const execution = integer(config.executionDelayBlocks, (1n << 64n) - 1n);
  const quorum = integer(config.quorumBps, 10000n);
  const deploy = (artifact, args) => ({ data: encodeDeployData({ abi: artifact.abi,
    bytecode: "0x" + artifact.evm.bytecode.object, args }), value: "0x0" });
  return { chainId: 8453, factory, liquidity: deploy(artifacts.liquidity, [factory, lpRecipient]),
    budget: deploy(artifacts.budget, [factory, delay, period, execution, Number(quorum)]),
    signed: false, broadcast: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const config = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
    const artifacts = JSON.parse(fs.readFileSync("out-solcjs/ajop-launch/AjopLaunchComponents.json", "utf8"));
    console.log(JSON.stringify(prepareComponents(config, artifacts), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}