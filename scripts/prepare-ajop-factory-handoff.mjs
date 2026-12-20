import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { encodeDeployData, getAddress, keccak256 } from "viem";
import { reviewAjopFactory } from "./review-ajop-factory-deployment.mjs";

const hex = value => "0x" + BigInt(value).toString(16);

// Creates a reviewable unsigned transaction. It never connects to a wallet or sends it.
export function factoryHandoff(artifact, review, now = Date.now()) {
  const q = review?.quote;
  if (review?.chainId !== 8453 || q?.chainId !== 8453 || review.signed !== false || review.broadcast !== false ||
      q.signed !== false || q.broadcast !== false || !Number.isFinite(Date.parse(q.expiresAt)) ||
      now >= Date.parse(q.expiresAt) || BigInt(q.fundingShortfallWei) !== 0n) throw Error("Fresh funded Base review required.");
  const operator = getAddress(review.operator), deployer = getAddress(review.deployer);
  const data = encodeDeployData({ abi: artifact.contract.abi, bytecode: "0x" + artifact.contract.evm.bytecode.object, args: [operator] });
  if (keccak256(data) !== review.creationDataKeccak) throw Error("Creation data differs from review.");
  const nonce = BigInt(q.deployerNonce);
  if (nonce > BigInt(Number.MAX_SAFE_INTEGER) || nonce < 0n) throw Error("Invalid nonce.");
  return { kind: "unsigned-factory-handoff", chainId: 8453, operator, deployer,
    predictedAddress: review.providers[0].predictedAddress, creationDataKeccak: review.creationDataKeccak,
    runtimeSha256: review.providers[0].runtimeSha256, expiresAt: q.expiresAt,
    maxTotalFeeEth: q.maxTotalFeeEth, transaction: { type: "0x2", chainId: "0x2105", from: deployer,
      nonce: hex(nonce), gas: hex(q.gasLimitWithBuffer), maxFeePerGas: hex(q.maxFeePerGasWei),
      maxPriorityFeePerGas: hex(q.priorityFeePerGasWei), value: "0x0", data },
    scope: "Factory only. No token launch, sale activation, signature or broadcast.",
    authorization: false, signed: false, broadcast: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const arg = name => { const i = process.argv.indexOf("--" + name); return i < 0 ? null : process.argv[i + 1]; };
  const artifact = JSON.parse(await readFile("out-solcjs/ajop-launch/AjopLaunchFactory.json", "utf8"));
  const review = await reviewAjopFactory({ artifact, operator: arg("operator"), deployer: arg("deployer"),
    urls: [process.env.BASE_MAINNET_RPC_URL || "https://mainnet.base.org",
      process.env.BASE_MAINNET_RPC_FALLBACK_URL || "https://base-rpc.publicnode.com"] });
  console.log(JSON.stringify(factoryHandoff(artifact, review), null, 2));
}
