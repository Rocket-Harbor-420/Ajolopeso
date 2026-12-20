import { pathToFileURL } from "node:url";
import { encodeDeployData, getAddress, getContractAddress, keccak256, zeroAddress } from "viem";
import { compileProgressive } from "./prepare-ajop-progressive-deployment.mjs";
import { estimateAjopCreation } from "./estimate-ajop-factory-deploy.mjs";

// This candidate mints the entire initial 10% to one freely transferable recipient.
// It is deliberately a review artifact, never a signing authorization.
export async function prepareTokenDraft({ artifact, deployer, initialRecipient, urls, fetchImpl = fetch, now = Date.now }) {
  const sender = getAddress(deployer), recipient = getAddress(initialRecipient);
  if (sender === zeroAddress || recipient === zeroAddress || !Array.isArray(urls) || urls.length !== 2 ||
      new Set(urls.map(url => new URL(url).origin)).size !== 2) throw Error("Two distinct RPC origins and nonzero public addresses are required.");
  const token = artifact.contracts.token;
  const data = encodeDeployData({ abi: token.abi, bytecode: "0x" + token.evm.bytecode.object, args: [recipient, sender] });
  const quotes = await Promise.all(urls.map(rpcUrl => estimateAjopCreation({ data, deployer: sender, operator: recipient,
    rpcUrl, fetchImpl, now, scope: "progressive token only; initial allocation is freely transferable" })));
  if (quotes.some(q => q.observedNonce !== quotes[0].observedNonce || BigInt(q.fundingShortfallWei) !== 0n)) {
    throw Error("RPC nonce disagreement or insufficient balance.");
  }
  const max = key => quotes.reduce((n, q) => BigInt(q[key]) > n ? BigInt(q[key]) : n, 0n);
  const hex = n => "0x" + n.toString(16);
  const nonce = BigInt(quotes[0].observedNonce);
  return { kind: "DRAFT-NO-SIGN-progressive-token", chainId: 8453, deployer: sender, initialRecipient: recipient,
    initialMint: "4200000000000", initialMintLocked: false, binder: sender,
    predictedAddress: getContractAddress({ from: sender, nonce }), dataKeccak256: keccak256(data),
    expiresAt: new Date(Math.min(...quotes.map(q => Date.parse(q.expiresAt)))).toISOString(),
    observations: quotes.map(q => ({ block: q.block, maxTotalFeeEth: q.maxTotalFeeEth, balanceEth: q.balanceEth,
      l1FeeUpperBoundWei: q.l1FeeUpperBoundWei, operatorFeeWei: q.operatorFeeWei })),
    transaction: { type: "0x2", chainId: "0x2105", from: sender, nonce: hex(nonce), value: "0x0", data,
      gas: hex(max("gasLimitWithBuffer")), maxFeePerGas: hex(max("maxFeePerGasWei")),
      maxPriorityFeePerGas: hex(max("priorityFeePerGasWei")) },
    authorization: false, readyForSigning: false, signed: false, broadcast: false,
    warning: "Do not sign this draft. Confirm the initial allocation and vesting, then regenerate the final contract and quote. This deploys only the token." };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [deployer, initialRecipient] = process.argv.slice(2);
  const urls = [process.env.BASE_MAINNET_RPC_URL, process.env.BASE_MAINNET_RPC_FALLBACK_URL];
  if (!deployer || !initialRecipient || urls.some(url => !url)) throw Error("Provide deployer, initial recipient and two HTTPS RPC environment variables.");
  console.log(JSON.stringify(await prepareTokenDraft({ artifact: compileProgressive(), deployer, initialRecipient, urls }), null, 2));
}
