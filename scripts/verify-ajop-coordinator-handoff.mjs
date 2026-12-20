import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { encodeDeployData, getAddress, getContractAddress, keccak256, zeroAddress } from "viem";
import { compileProgressive } from "./prepare-ajop-progressive-deployment.mjs";

// Verify the exact unsigned creation payload against a fresh compilation.
// This does not connect to a wallet or establish current network funding.
export function verifyCoordinatorHandoff(draft, artifact, expected, now = Date.now()) {
  const address = value => {
    if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value)) throw Error("Invalid address.");
    const result = getAddress(value);
    if (result === zeroAddress) throw Error("Zero address.");
    return result;
  };
  const quantity = value => {
    if (typeof value !== "string" || !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(value)) throw Error("Invalid transaction quantity.");
    return BigInt(value);
  };
  const operator = address(expected?.operator), deployer = address(expected?.deployer);
  const tx = draft?.transaction;
  const allowed = ["type", "chainId", "from", "nonce", "value", "data", "gas", "maxFeePerGas", "maxPriorityFeePerGas"];
  if (draft?.kind !== "unsigned-progressive-coordinator-handoff" || draft.chainId !== 8453 ||
      draft.signed !== false || draft.broadcast !== false || draft.readyForWalletReview !== true ||
      !Number.isFinite(Date.parse(draft.expiresAt)) || Date.parse(draft.expiresAt) <= now ||
      address(draft.operator) !== operator || address(draft.deployer) !== deployer ||
      !tx || Object.keys(tx).some(key => !allowed.includes(key)) || tx.type !== "0x2" ||
      quantity(tx.chainId) !== 8453n || address(tx.from) !== deployer || quantity(tx.value) !== 0n) {
    throw Error("Invalid, expired or mismatched unsigned coordinator draft.");
  }
  const nonce = quantity(tx.nonce), gas = quantity(tx.gas), fee = quantity(tx.maxFeePerGas);
  const tip = quantity(tx.maxPriorityFeePerGas);
  if (gas === 0n || fee === 0n || tip > fee) throw Error("Invalid gas limits.");
  const contract = artifact.contracts.coordinator;
  const data = encodeDeployData({ abi: contract.abi, bytecode: "0x" + contract.evm.bytecode.object, args: [operator] });
  const predicted = getContractAddress({ from: deployer, nonce });
  if (tx.data !== data || draft.dataKeccak256 !== keccak256(data) || address(draft.predictedAddress) !== predicted ||
      draft.compiler !== artifact.compiler) throw Error("Creation payload differs from the compiled coordinator.");
  return { chainId: 8453, operator, deployer, predictedAddress: predicted, nonce: nonce.toString(),
    gas: gas.toString(), maxFeePerGasWei: fee.toString(), executionFeeCeilingWei: (gas * fee).toString(),
    dataKeccak256: keccak256(data), expiresAt: draft.expiresAt, signed: false, broadcast: false,
    scope: "Offline payload integrity only. Refresh network nonce, balance and L1 fees before signing." };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [file, operator, deployer] = process.argv.slice(2);
    if (!file || !operator || !deployer) throw Error("Provide draft, operator and deployer.");
    const draft = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    console.log(JSON.stringify(verifyCoordinatorHandoff(draft, compileProgressive(), { operator, deployer }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
