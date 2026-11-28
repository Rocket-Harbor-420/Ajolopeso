import { createPublicClient, http } from "viem";
import { arbitrum, arbitrumSepolia } from "viem/chains";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ERC20_ABI = [
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
];
const FACTORY_ABI = [
  {
    type: "function",
    name: "feeAmountTickSpacing",
    stateMutability: "view",
    inputs: [{ type: "uint24" }],
    outputs: [{ type: "int24" }],
  },
];

export const NETWORK_REFERENCES = [
  {
    name: "Arbitrum One",
    chain: arbitrum,
    contracts: [
      { name: "USDT0", address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
      { name: "UniswapV3Factory", address: "0x1F98431c8aD98523631AE4a59f267346ea31F984", feeTiers: [500, 3000, 10000] },
      { name: "QuoterV2", address: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e" },
      { name: "SwapRouter02", address: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45" },
      { name: "UniversalRouter", address: "0xa51afafe0263b40edaef0df8781ea9aa03e381a3" },
    ],
  },
  {
    name: "Arbitrum Sepolia",
    chain: arbitrumSepolia,
    contracts: [
      { name: "UniswapV3Factory", address: "0x248AB79Bbb9bC29bB72f7Cd42F17e054Fc40188e", feeTiers: [500, 3000, 10000] },
      { name: "QuoterV2", address: "0x2779a0CC1c3e0E44D2542EC3e79e3864Ae93Ef0B" },
      { name: "SwapRouter02", address: "0x101F443B4d1b059569D643917553c771E1b9663E" },
      { name: "UniversalRouter", address: "0x4A7b5Da61326A6379179b40d00F57E5bbDC962c2" },
    ],
  },
];

export async function verifyNetworkReferences(client, network) {
  const errors = [];
  const chainId = await client.getChainId();
  if (chainId !== network.chain.id) {
    return {
      name: network.name,
      chainId,
      ok: false,
      errors: [`RPC chain ID ${chainId}; se esperaba ${network.chain.id}.`],
    };
  }

  for (const contract of network.contracts) {
    const code = await client.getBytecode({ address: contract.address });
    if (!code || code === "0x") {
      errors.push(`${contract.name}: no hay bytecode en ${contract.address}.`);
      continue;
    }

    if (contract.decimals !== undefined) {
      const decimals = await client.readContract({ address: contract.address, abi: ERC20_ABI, functionName: "decimals" });
      if (Number(decimals) !== contract.decimals) {
        errors.push(`${contract.name}: decimales ${decimals}; se esperaban ${contract.decimals}.`);
      }
    }

    for (const fee of contract.feeTiers ?? []) {
      const tickSpacing = await client.readContract({
        address: contract.address,
        abi: FACTORY_ABI,
        functionName: "feeAmountTickSpacing",
        args: [fee],
      });
      if (Number(tickSpacing) <= 0) errors.push(`${contract.name}: fee tier ${fee} no está habilitado.`);
    }
  }

  return { name: network.name, chainId, ok: errors.length === 0, errors };
}

export async function verifyAllNetworks() {
  return Promise.all(NETWORK_REFERENCES.map(async (network) => {
    const client = createPublicClient({ chain: network.chain, transport: http() });
    try {
      return await verifyNetworkReferences(client, network);
    } catch {
      return { name: network.name, ok: false, errors: ["No se pudo consultar el RPC público."] };
    }
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const results = await verifyAllNetworks();
  for (const result of results) {
    console.log(`${result.ok ? "OK" : "ERROR"} ${result.name}${result.chainId ? ` (${result.chainId})` : ""}`);
    for (const error of result.errors) console.error(`  - ${error}`);
  }
  if (results.some((result) => !result.ok)) process.exitCode = 1;
}
