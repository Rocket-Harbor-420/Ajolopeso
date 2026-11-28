import { createPublicClient, http, isAddress } from "viem";
import path from "node:path";
import { fileURLToPath } from "node:url";

const EXPECTED_CHAIN_ID = 421614;
const EXPECTED_OPERATOR = "0x556cA364EA9512fca9E501349630EfF15f16B9a9";
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const DEFAULT_RPC = "https://sepolia-rollup.arbitrum.io/rpc";

const ADDRESS_FIELDS = [
  "AJOP_DEPLOYER_ADDRESS",
  "AJOP_TIMELOCK_PROPOSER",
  "AJOP_EMERGENCY_GUARDIAN",
  "AJOP_OPERATOR_ADDRESS",
  "AJOP_LIQUIDITY_TREASURY",
  "AJOP_DEVELOPMENT_TREASURY",
];
const POSITIVE_INTEGER_FIELDS = ["AJOP_MAX_SUPPLY", "AXO_MAX_SUPPLY", "AJOP_MAX_PRICE_AGE"];

export function validateDeployConfig(env) {
  const errors = [];
  const addresses = {};

  for (const field of ADDRESS_FIELDS) {
    const value = env[field];
    if (!value) {
      errors.push(`Falta ${field}.`);
    } else if (!isAddress(value)) {
      errors.push(`${field} no es una dirección EVM válida.`);
    } else if (value.toLowerCase() === ZERO_ADDRESS.toLowerCase()) {
      errors.push(`${field} no puede ser la dirección cero.`);
    } else {
      addresses[field] = value.toLowerCase();
    }
  }

  for (const field of POSITIVE_INTEGER_FIELDS) {
    const value = env[field];
    if (!value || !/^\d+$/.test(value) || BigInt(value) <= 0n) {
      errors.push(`${field} debe ser un entero positivo.`);
    }
  }

  if (addresses.AJOP_OPERATOR_ADDRESS && addresses.AJOP_OPERATOR_ADDRESS !== EXPECTED_OPERATOR.toLowerCase()) {
    errors.push("AJOP_OPERATOR_ADDRESS no coincide con la dirección fijada en el script de despliegue.");
  }

  const deployer = addresses.AJOP_DEPLOYER_ADDRESS;
  const governanceProposer = addresses.AJOP_TIMELOCK_PROPOSER;
  const guardian = addresses.AJOP_EMERGENCY_GUARDIAN;
  if (guardian) {
    const independentRoles = [
      ["AJOP_DEPLOYER_ADDRESS", deployer],
      ["AJOP_TIMELOCK_PROPOSER", governanceProposer],
      ["AJOP_OPERATOR_ADDRESS", addresses.AJOP_OPERATOR_ADDRESS],
      ["AJOP_LIQUIDITY_TREASURY", addresses.AJOP_LIQUIDITY_TREASURY],
      ["AJOP_DEVELOPMENT_TREASURY", addresses.AJOP_DEVELOPMENT_TREASURY],
    ];
    for (const [field, address] of independentRoles) {
      if (address && guardian === address) errors.push(`El guardián debe ser independiente de ${field}.`);
    }
  }

  const treasuryFields = ["AJOP_OPERATOR_ADDRESS", "AJOP_LIQUIDITY_TREASURY", "AJOP_DEVELOPMENT_TREASURY"];
  const treasuryAddresses = treasuryFields.map((field) => addresses[field]).filter(Boolean);
  if (new Set(treasuryAddresses).size !== treasuryAddresses.length) {
    errors.push("Operador y tesorerías deben usar direcciones diferentes.");
  }

  for (const field of ["AJOP_OPERATOR_ADDRESS", "AJOP_LIQUIDITY_TREASURY", "AJOP_DEVELOPMENT_TREASURY"]) {
    if (addresses[field] && governanceProposer && addresses[field] === governanceProposer) {
      errors.push("El proponente del timelock debe ser distinto del operador y de las tesorerías.");
      break;
    }
  }

  return errors;
}

export async function runPreflight(env = process.env) {
  const errors = validateDeployConfig(env);
  if (errors.length) {
    for (const error of errors) console.error(`ERROR: ${error}`);
    return 1;
  }

  const rpcUrl = env.ARBITRUM_SEPOLIA_RPC_URL || DEFAULT_RPC;
  let client;
  try {
    const parsedUrl = new URL(rpcUrl);
    if (parsedUrl.protocol !== "https:") throw new Error("El RPC debe usar HTTPS.");
    client = createPublicClient({ transport: http(rpcUrl) });
    const chainId = await client.getChainId();
    if (chainId !== EXPECTED_CHAIN_ID) {
      console.error(`ERROR: el RPC reporta chain ID ${chainId}; se requiere ${EXPECTED_CHAIN_ID}.`);
      return 1;
    }
    const proposerCode = await client.getCode({ address: env.AJOP_TIMELOCK_PROPOSER });
    if (!proposerCode || proposerCode === "0x") {
      console.error("ERROR: AJOP_TIMELOCK_PROPOSER debe ser una multisig/contrato desplegado en Arbitrum Sepolia.");
      return 1;
    }
    const balance = await client.getBalance({ address: env.AJOP_DEPLOYER_ADDRESS });
    if (balance === 0n) {
      console.error("ERROR: el deployer no tiene ETH de Arbitrum Sepolia para gas.");
      return 1;
    }
    const blockNumber = await client.getBlockNumber();
    console.log(`Preflight correcto: Arbitrum Sepolia (421614), bloque ${blockNumber}.`);
    console.log("El deployer tiene saldo de testnet; confirma por separado que alcance para desplegar todos los contratos.");
    console.log("No se firmó ni envió ninguna transacción. No se leyó ninguna llave privada.");
    return 0;
  } catch {
    console.error("ERROR: no se pudo validar el RPC o el saldo. Revisa el endpoint sin copiar secretos a logs.");
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  process.exitCode = await runPreflight();
}
