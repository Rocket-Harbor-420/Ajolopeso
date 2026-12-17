import { encodeFunctionData, serializeTransaction } from "viem";

export const BASE_GAS_PRICE_ORACLE = "0x420000000000000000000000000000000000000F";
const oracleAbi = [
  { type: "function", name: "getL1Fee", stateMutability: "view", inputs: [{ name: "data", type: "bytes" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "getOperatorFee", stateMutability: "view", inputs: [{ name: "gasUsed", type: "uint256" }], outputs: [{ type: "uint256" }] },
];
const quantity = value => {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) throw Error("Invalid fee quantity.");
  return BigInt(value);
};
const word = value => {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) throw Error("Invalid oracle result.");
  return BigInt(value);
};

// Read-only estimate for an unsigned type-2 transfer. Fees can change before signing.
export async function estimateBasePilotFees({ rpc, block, header, payer, token, data, gas, gasPrice }) {
  const baseFee = quantity(header?.baseFeePerGas);
  const nonce = quantity(await rpc("eth_getTransactionCount", [payer, block]));
  if (nonce > BigInt(Number.MAX_SAFE_INTEGER) || gas <= 0n || gasPrice <= 0n || baseFee <= 0n) throw Error("Invalid fee inputs.");
  const priority = gasPrice > baseFee ? gasPrice - baseFee : 0n;
  const maxFeePerGas = 2n * baseFee + priority;
  const gasLimit = (gas * 120n + 99n) / 100n;
  const unsigned = serializeTransaction({ type: "eip1559", chainId: 8453, nonce: Number(nonce),
    gas: gasLimit, maxFeePerGas, maxPriorityFeePerGas: priority, to: token, data, value: 0n });
  const [l1, operator] = await Promise.all([
    rpc("eth_call", [{ to: BASE_GAS_PRICE_ORACLE, data: encodeFunctionData({ abi: oracleAbi, functionName: "getL1Fee", args: [unsigned] }) }, block]),
    rpc("eth_call", [{ to: BASE_GAS_PRICE_ORACLE, data: encodeFunctionData({ abi: oracleAbi, functionName: "getOperatorFee", args: [gasLimit] }) }, block]),
  ]);
  const l1Fee = word(l1), operatorFee = word(operator);
  const executionCeiling = gasLimit * maxFeePerGas;
  return { nonce, gasLimit, maxFeePerGas, l1Fee, operatorFee, executionCeiling,
    estimatedTotal: executionCeiling + l1Fee + operatorFee };
}