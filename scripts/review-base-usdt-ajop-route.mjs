import { createPublicClient, http, parseAbi, getAddress, keccak256, zeroAddress } from "viem";
import { pathToFileURL } from "node:url";

// Candidate bridged representation. Selection here permits read-only review only.
export const ROUTE = Object.freeze({
  chainId: 8453,
  usdt: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
  ethereumUsdt: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  router: "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24",
});
const abi = parseAbi([
  "function decimals() view returns (uint8)", "function l1Token() view returns (address)",
  "function factory() view returns (address)", "function getPair(address,address) view returns (address)",
  "function token0() view returns (address)", "function token1() view returns (address)",
  "function getReserves() view returns (uint112,uint112,uint32)",
  "function getAmountsIn(uint256,address[]) view returns (uint256[])",
]);
const eq = (a, b) => getAddress(a) === getAddress(b);
const check = (condition, message) => { if (!condition) throw Error(message); };

// Both providers must agree at the same finalized block. No signing or sending methods.
export async function reviewRoute(clients, now = () => new Date()) {
  check(clients.length === 2, "Two RPC clients required.");
  const heads = await Promise.all(clients.map(async c => {
    check(await c.getChainId() === ROUTE.chainId, "Wrong chain.");
    return c.getBlock({ blockTag: "finalized" });
  }));
  const blockNumber = heads.reduce((a, b) => a < b.number ? a : b.number, heads[0].number);
  const observations = await Promise.all(clients.map(async c => {
    const block = await c.getBlock({ blockNumber });
    const read = (address, functionName, args = []) => c.readContract({ address, abi, functionName, args, blockNumber });
    const code = async address => {
      const bytes = await c.getCode({ address, blockNumber });
      check(bytes && bytes !== "0x", "Missing contract code.");
      return keccak256(bytes);
    };
    const [usdtCode, usdcCode, routerCode] = await Promise.all([code(ROUTE.usdt), code(ROUTE.usdc), code(ROUTE.router)]);
    const [decimals, usdcDecimals, l1Token, factory] = await Promise.all([
      read(ROUTE.usdt, "decimals"), read(ROUTE.usdc, "decimals"), read(ROUTE.usdt, "l1Token"), read(ROUTE.router, "factory"),
    ]);
    check(decimals === 6 && usdcDecimals === 6 && eq(l1Token, ROUTE.ethereumUsdt), "Unexpected token identity.");
    check(!eq(factory, zeroAddress), "Missing router factory.");
    const pair = await read(factory, "getPair", [ROUTE.usdt, ROUTE.usdc]);
    check(!eq(pair, zeroAddress), "Direct USDT/USDC pair unavailable.");
    const [factoryCode, pairCode, token0, token1, reserves, quote] = await Promise.all([
      code(factory), code(pair), read(pair, "token0"), read(pair, "token1"), read(pair, "getReserves"),
      read(ROUTE.router, "getAmountsIn", [1_000_000n, [ROUTE.usdt, ROUTE.usdc]]),
    ]);
    check((eq(token0, ROUTE.usdt) && eq(token1, ROUTE.usdc)) ||
      (eq(token1, ROUTE.usdt) && eq(token0, ROUTE.usdc)), "Wrong pair tokens.");
    check(reserves[0] > 0n && reserves[1] > 0n && quote.length === 2 && quote[0] > 0n && quote[1] === 1_000_000n,
      "No usable direct quote.");
    return { blockHash: block.hash, usdtCode, usdcCode, routerCode, factory: getAddress(factory), factoryCode,
      pair: getAddress(pair), pairCode, token0: getAddress(token0), token1: getAddress(token1),
      reserves: reserves.map(String), inputForOneUsdc: quote[0].toString() };
  }));
  check(JSON.stringify(observations[0]) === JSON.stringify(observations[1]), "RPC observations disagree.");
  return { kind: "read-only-route-review", observedAt: now().toISOString(), chainId: ROUTE.chainId,
    blockNumber: blockNumber.toString(), route: ROUTE, ...observations[0],
    signed: false, broadcast: false, approvedForLaunch: false };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const urls = [process.env.BASE_MAINNET_RPC_URL || "https://mainnet.base.org",
    process.env.BASE_MAINNET_RPC_FALLBACK_URL || "https://base-rpc.publicnode.com"];
  check(new Set(urls.map(u => new URL(u).origin)).size === 2 && urls.every(u => new URL(u).protocol === "https:"),
    "Two distinct HTTPS RPC origins required.");
  const clients = urls.map(u => createPublicClient({ transport: http(u, { retryCount: 0, timeout: 15000 }) }));
  console.log(JSON.stringify(await reviewRoute(clients), null, 2));
}
