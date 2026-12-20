// Run with npm dependencies installed and ganache available.
// AJOP_GANACHE_MODULE may point to an existing local ganache installation.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import solc from "solc";
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, createWalletClient, custom, parseUnits } from "viem";

const require = createRequire(import.meta.url);
const ganache = require(process.env.AJOP_GANACHE_MODULE || "ganache");
const root = process.cwd();
const mock = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
contract MockStable is ERC20 {
    constructor(string memory name_) ERC20(name_, name_) {}
    function decimals() public pure override returns (uint8) { return 6; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}`;
const input = {
  language: "Solidity",
  sources: {
    "src/governance/AjopGovernedDistribution.sol": { content: readFileSync(resolve(root, "src/governance/AjopGovernedDistribution.sol"), "utf8") },
    "Mock.sol": { content: mock },
    "test/governance/MockV2.sol": { content: readFileSync(resolve(root, "test/governance/MockV2.sol"), "utf8") }
  },
  settings: { optimizer: { enabled: true, runs: 200 }, viaIR: true, evmVersion: "shanghai",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } }
};
const output = JSON.parse(solc.compile(JSON.stringify(input), { import: (path) => {
  const file = [resolve(root, path), resolve(root, "node_modules", path)].find(existsSync);
  return file ? { contents: readFileSync(file, "utf8") } : { error: "Import not found: " + path };
}}));
const errors = (output.errors || []).filter(x => x.severity === "error");
assert.equal(errors.length, 0, errors.map(x => x.formattedMessage).join("\n"));
const artifact = (file, name) => {
  const c = output.contracts[file][name];
  return { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
};
const stable = artifact("Mock.sol", "MockStable");
const sale = artifact("src/governance/AjopGovernedDistribution.sol", "AjopGovernedDistribution");
const managerArtifact = artifact("src/governance/AjopLiquidityManager.sol", "AjopLiquidityManager");
const routerArtifact = artifact("test/governance/MockV2.sol", "MockV2Router");
const A = 10n ** 18n;
const S = 10n ** 6n;

async function setup(withLiquidity = false, bindManager = true) {
  const provider = ganache.provider({ logging: { quiet: true }, chain: { hardfork: "shanghai" }, wallet: { totalAccounts: 5 } });
  const client = createPublicClient({ transport: custom(provider) });
  const accounts = await provider.request({ method: "eth_accounts", params: [] });
  const localAccounts = provider.getInitialAccounts();
  const wallets = accounts.map(address => createWalletClient({ account: privateKeyToAccount(localAccounts[address.toLowerCase()].secretKey), chain: { id: 1337, name: "Local", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://localhost"] } } }, transport: custom(provider) }));
  async function deploy(a, args) {
    const hash = await wallets[0].deployContract({ ...a, args });
    const receipt = await client.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, "success");
    return receipt.contractAddress;
  }
  async function write(i, address, abi, functionName, args = []) {
    const { request } = await client.simulateContract({ account: accounts[i], address, abi, functionName, args });
    const hash = await wallets[i].writeContract({ ...request, gas: 6_000_000n });
    const receipt = await client.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, "success");
  }
  const read = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args });
  const usdc = await deploy(stable, ["USDC"]);
  const usdt = await deploy(stable, ["USDT"]);
  const router = withLiquidity ? await deploy(routerArtifact, []) : null;
  const manager = withLiquidity ? await deploy(managerArtifact, [accounts[0], router, accounts[3], usdc, usdt, 1000n]) : null;
  const ajop = await deploy(sale, [accounts[0], accounts[0], accounts[2], manager || accounts[3], usdc, usdt, 3600n]);
  if (manager && bindManager) await write(0, manager, managerArtifact.abi, "bindSale", [ajop]);
  await write(0, ajop, sale.abi, "unpause");
  const advance = async n => {
    await provider.request({ method: "evm_increaseTime", params: [n] });
    await provider.request({ method: "evm_mine", params: [] });
  };
  return { provider, accounts, usdc, usdt, ajop, write, read, advance, client, manager, router, deploy };
}

test("binding rejects an incompatible contract and accepts the intended sale only once", async () => {
  const x = await setup(true, false);
  try {
    const { accounts, usdc, usdt, ajop, manager, write, read, deploy } = x;
    await assert.rejects(write(0, manager, managerArtifact.abi, "bindSale", [usdc]));
    const incompatible = await deploy(sale, [accounts[0], accounts[0], accounts[2], accounts[3], usdc, usdt, 3600n]);
    await assert.rejects(write(0, manager, managerArtifact.abi, "bindSale", [incompatible]));
    assert.equal(await read(manager, managerArtifact.abi, "ajop"), "0x0000000000000000000000000000000000000000");
    await assert.rejects(write(1, manager, managerArtifact.abi, "bindSale", [ajop]));
    await write(0, manager, managerArtifact.abi, "bindSale", [ajop]);
    assert.equal((await read(manager, managerArtifact.abi, "ajop")).toLowerCase(), ajop.toLowerCase());
    await assert.rejects(write(0, manager, managerArtifact.abi, "bindSale", [accounts[1]]));
  } finally { await x.provider.disconnect(); }
});

test("external split, DAO purchase, vote reservation and early exit penalty", async () => {
  const x = await setup();
  try {
    const { accounts, usdc, ajop, write, read, advance } = x;
    await write(0, usdc, stable.abi, "mint", [accounts[1], 40_000n * S]);
    await write(1, usdc, stable.abi, "approve", [ajop, 40_000n * S]);
    await write(1, ajop, sale.abi, "buy", [usdc, 4_000_000n * A, 40_000n * S]);
    const vault = accounts[2];
    assert.equal(await read(usdc, stable.abi, "balanceOf", [vault]), 20_000n * S);
    assert.equal(await read(usdc, stable.abi, "balanceOf", [accounts[3]]), 10_000n * S);
    assert.equal(await read(ajop, sale.abi, "developmentBalance", [usdc]), 10_000n * S);
    await write(0, ajop, sale.abi, "stake", [4_000_000n * A]);
    const hash = "0x" + "11".repeat(32);
    await write(0, ajop, sale.abi, "propose", [accounts[4], usdc, 1_000_000n * A, hash]);
    await write(0, ajop, sale.abi, "propose", [accounts[4], usdc, 1_000_000n * A, hash]);
    await write(0, ajop, sale.abi, "vote", [1n, 1n, 4_000_000n * A, true]);
    await assert.rejects(write(0, ajop, sale.abi, "vote", [2n, 1n, 4_000_000n * A, true]));
    await assert.rejects(write(0, ajop, sale.abi, "withdraw", [1n]));
    await advance(3601);
    await write(0, ajop, sale.abi, "finalize", [1n]);
    assert.equal(await read(ajop, sale.abi, "developmentBalance", [usdc]), 0n);
    await write(0, ajop, sale.abi, "execute", [1n]);
    assert.equal(await read(usdc, stable.abi, "balanceOf", [accounts[2]]), 30_000n * S);
    assert.equal(await read(ajop, sale.abi, "balanceOf", [accounts[4]]), 1_000_000n * A);
    assert.equal(await read(usdc, stable.abi, "balanceOf", [vault]), 30_000n * S);
    await write(0, ajop, sale.abi, "settleVote", [1n, 1n]);
    await assert.rejects(write(0, ajop, sale.abi, "vote", [2n, 1n, 1n, true]));
    await assert.rejects(write(0, ajop, sale.abi, "withdraw", [1n]));
    await write(0, ajop, sale.abi, "stake", [100n * A]);
    await write(0, ajop, sale.abi, "withdraw", [2n]);
    assert.equal(await read(ajop, sale.abi, "balanceOf", [vault]), 50n * A);
    await advance(365 * 86400 + 1);
    await write(0, ajop, sale.abi, "withdraw", [1n]);
    assert.equal(await read(ajop, sale.abi, "issued"), 2_100_000_000_000n * A + 5_000_000n * A);
  } finally { await x.provider.disconnect(); }
});

test("mature withdrawal has no penalty; cap rejects excess issuance", async () => {
  const x = await setup();
  try {
    const { accounts, usdc, ajop, write, read, advance } = x;
    await write(0, ajop, sale.abi, "stake", [100n * A]);
    await advance(365 * 86400 + 1);
    await write(0, ajop, sale.abi, "withdraw", [1n]);
    const vault = accounts[2];
    assert.equal(await read(ajop, sale.abi, "balanceOf", [vault]), 0n);
    await assert.rejects(write(1, ajop, sale.abi, "buy", [usdc, 42_000_000_000_000n * A, 1n]));
    assert.equal(await read(ajop, sale.abi, "issued"), 2_100_000_000_000n * A);
  } finally { await x.provider.disconnect(); }
});
test("absolute lifetime issuance cap holds at the boundary", async () => {
  const x = await setup();
  try {
    const { accounts, usdc, ajop, write, read } = x;
    const remaining = 39_900_000_000_000n * A;
    const payment = 399_000_000_000n * S;
    await write(0, usdc, stable.abi, "mint", [accounts[1], payment + S]);
    await write(1, usdc, stable.abi, "approve", [ajop, payment + S]);
    await write(1, ajop, sale.abi, "buy", [usdc, remaining, payment]);
    assert.equal(await read(ajop, sale.abi, "issued"), 42_000_000_000_000n * A);
    assert.equal(await read(ajop, sale.abi, "totalSupply"), 42_000_000_000_000n * A);
    await assert.rejects(write(1, ajop, sale.abi, "buy", [usdc, 100n * A, S]));
    assert.equal(await read(ajop, sale.abi, "issued"), 42_000_000_000_000n * A);
  } finally { await x.provider.disconnect(); }
});

test("expired approval releases reserved budget and issuance", async () => {
  const x = await setup();
  try {
    const { accounts, usdc, ajop, write, read, advance } = x;
    await write(0, usdc, stable.abi, "mint", [accounts[1], 40_000n * S]);
    await write(1, usdc, stable.abi, "approve", [ajop, 40_000n * S]);
    await write(1, ajop, sale.abi, "buy", [usdc, 4_000_000n * A, 40_000n * S]);
    await write(0, ajop, sale.abi, "stake", [4_000_000n * A]);
    await write(0, ajop, sale.abi, "propose", [accounts[4], usdc, 1_000_000n * A, "0x" + "22".repeat(32)]);
    await write(0, ajop, sale.abi, "vote", [1n, 1n, 4_000_000n * A, true]);
    await advance(3601);
    await write(0, ajop, sale.abi, "finalize", [1n]);
    assert.equal(await read(ajop, sale.abi, "reservedIssuance"), 1_000_000n * A);
    assert.equal(await read(ajop, sale.abi, "developmentBalance", [usdc]), 0n);
    await advance(30 * 86400 + 1);
    await write(0, ajop, sale.abi, "expire", [1n]);
    assert.equal(await read(ajop, sale.abi, "reservedIssuance"), 0n);
    assert.equal(await read(ajop, sale.abi, "developmentBalance", [usdc]), 10_000n * S);
    await write(0, ajop, sale.abi, "settleVote", [1n, 1n]);
    await write(0, ajop, sale.abi, "withdraw", [1n]);
  } finally { await x.provider.disconnect(); }
});
test("liquidity manager supplies both assets after seed; missing AJOP defers safely", async () => {
  const x = await setup(true);
  try {
    const { accounts, usdc, ajop, manager, router, write, read } = x;
    await write(0, usdc, stable.abi, "mint", [manager, 100n * S]);
    await write(0, ajop, sale.abi, "transfer", [manager, 20_000n * A]);
    await write(0, manager, managerArtifact.abi, "seed", [usdc, 100n * S]);
    const pair = await read(router, routerArtifact.abi, "getPair", [usdc, ajop]);
    assert.notEqual(pair, "0x0000000000000000000000000000000000000000");
    await write(0, usdc, stable.abi, "mint", [accounts[1], 800n * S]);
    await write(1, usdc, stable.abi, "approve", [ajop, 800n * S]);
    await write(1, ajop, sale.abi, "buy", [usdc, 40_000n * A, 400n * S]);
    assert.equal(await read(usdc, stable.abi, "balanceOf", [pair]), 200n * S);
    assert.equal(await read(ajop, sale.abi, "balanceOf", [pair]), 20_000n * A);
    assert.equal(await read(router, routerArtifact.abi, "lpBalance", [accounts[3]]), 2n);
    await write(1, ajop, sale.abi, "buy", [usdc, 40_000n * A, 400n * S]);
    assert.equal(await read(usdc, stable.abi, "balanceOf", [manager]), 100n * S);
    assert.equal(await read(router, routerArtifact.abi, "lpBalance", [accounts[3]]), 2n);
    await write(0, ajop, sale.abi, "transfer", [manager, 10_000n * A]);
    await write(1, manager, managerArtifact.abi, "process", [usdc]);
    assert.equal(await read(usdc, stable.abi, "balanceOf", [pair]), 300n * S);
    assert.equal(await read(ajop, sale.abi, "balanceOf", [pair]), 30_000n * A);
    assert.equal(await read(router, routerArtifact.abi, "lpBalance", [accounts[3]]), 3n);
  } finally { await x.provider.disconnect(); }
});
