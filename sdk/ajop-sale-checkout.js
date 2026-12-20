import { encodeFunctionData, getAddress, keccak256, parseAbi, zeroAddress } from "viem";

export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const saleAbi = parseAbi([
  "function quoteTokens(uint256) view returns (uint256)", "function buyTokens(uint256,uint256) returns (uint256)",
  "function paused() view returns (bool)", "function saleStartsAt() view returns (uint64)",
  "function saleEndsAt() view returns (uint64)", "function treasury() view returns (address)",
]);
const adapterAbi = parseAbi([
  "function usdt() view returns (address)", "function sale() view returns (address)",
  "function router() view returns (address)", "function buyWithUsdt(uint256,uint256,uint256) returns (uint256)",
]);
const tokenAbi = parseAbi([
  "function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)", "function decimals() view returns (uint8)",
]);
const routerAbi = parseAbi(["function getAmountsIn(uint256,address[]) view returns (uint256[])"]);
const address = value => {
  const result = getAddress(value);
  if (result === zeroAddress) throw new Error("Zero address is not permitted.");
  return result;
};
const hash = value => {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) throw new Error("A runtime hash is required.");
  return value.toLowerCase();
};

/** Prepare wallet requests only. Manifest must come from the operator's verified deployment. */
export async function prepareAjopPurchase({ client, manifest, buyer, asset, ajopAmount, maxUsdtIn, deadline }) {
  if (await client.getChainId() !== 8453 || manifest?.chainId !== 8453) throw new Error("Base Mainnet required.");
  if (!["USDC", "USDT"].includes(asset) || typeof ajopAmount !== "bigint" || ajopAmount <= 0n ||
      ajopAmount % 400_000_000_000_000n !== 0n) throw new Error("Invalid asset or AJOP lot.");
  const account = address(buyer), sale = address(manifest.sale.address);
  const block = await client.getBlock({ blockTag: "latest" });
  const blockNumber = block.number;
  const verifyCode = async (entry) => {
    const at = address(entry.address), code = await client.getCode({ address: at, blockNumber });
    if (!code || code === "0x" || keccak256(code).toLowerCase() !== hash(entry.runtimeKeccak256)) {
      throw new Error("Deployment runtime mismatch.");
    }
    return at;
  };
  await verifyCode(manifest.sale);
  const read = (at, abi, functionName, args = []) => client.readContract({ address: at, abi, functionName, args, blockNumber });
  const [paused, start, end, treasury, cost] = await Promise.all([
    read(sale, saleAbi, "paused"), read(sale, saleAbi, "saleStartsAt"), read(sale, saleAbi, "saleEndsAt"),
    read(sale, saleAbi, "treasury"), read(sale, saleAbi, "quoteTokens", [ajopAmount]),
  ]);
  if (paused || block.timestamp < start || block.timestamp >= end || address(treasury) === account || cost <= 0n) {
    throw new Error("Sale unavailable for this buyer.");
  }
  let token = BASE_USDC, spender = sale, paymentLimit = cost, purchase;
  if (asset === "USDT") {
    if (!manifest.usdtAdapter || !manifest.usdt || !manifest.router || typeof maxUsdtIn !== "bigint" ||
        maxUsdtIn <= 0n || typeof deadline !== "bigint" || deadline <= block.timestamp || deadline > block.timestamp + 900n) {
      throw new Error("Verified USDT route, explicit maximum and short deadline required.");
    }
    spender = await verifyCode(manifest.usdtAdapter);
    const router = await verifyCode(manifest.router);
    token = address(manifest.usdt);
    const [actualToken, actualSale, actualRouter] = await Promise.all([
      read(spender, adapterAbi, "usdt"), read(spender, adapterAbi, "sale"), read(spender, adapterAbi, "router"),
    ]);
    if (address(actualToken) !== token || address(actualSale) !== sale || address(actualRouter) !== router || token === BASE_USDC) {
      throw new Error("USDT adapter configuration mismatch.");
    }
    const amounts = await read(router, routerAbi, "getAmountsIn", [cost, [token, BASE_USDC]]);
    if (amounts.length !== 2 || amounts[1] !== cost || amounts[0] <= 0n || amounts[0] > maxUsdtIn) {
      throw new Error("USDT quote exceeds the approved maximum.");
    }
    paymentLimit = maxUsdtIn;
    purchase = { to: spender, data: encodeFunctionData({ abi: adapterAbi, functionName: "buyWithUsdt", args: [ajopAmount, paymentLimit, deadline] }) };
  } else {
    purchase = { to: sale, data: encodeFunctionData({ abi: saleAbi, functionName: "buyTokens", args: [ajopAmount, cost] }) };
  }
  const [decimals, balance, allowance] = await Promise.all([
    read(token, tokenAbi, "decimals"), read(token, tokenAbi, "balanceOf", [account]),
    read(token, tokenAbi, "allowance", [account, spender]),
  ]);
  if (decimals !== 6 || balance < paymentLimit) throw new Error("Insufficient balance or unexpected token decimals.");
  const transactions = [];
  const approve = amount => ({ to: token, data: encodeFunctionData({ abi: tokenAbi, functionName: "approve", args: [spender, amount] }) });
  if (allowance < paymentLimit) {
    if (allowance !== 0n) transactions.push(approve(0n));
    transactions.push(approve(paymentLimit));
  }
  transactions.push(purchase);
  return { chainId: 8453, account, asset, token, ajopAmount, usdcCost: cost, paymentLimit, blockNumber, transactions };
}
