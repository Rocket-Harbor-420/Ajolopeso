import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "scripts", "hash-base-usdc-invoice-router-runtime.mjs");
const treasury = "0x1111111111111111111111111111111111111111";
const manager = "0x2222222222222222222222222222222222222222";

function runHash(args = []) {
  const output = execFileSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(output);
}

test("runtime hash includes both constructor immutables and is deterministic", () => {
  const args = ["--treasury", treasury, "--manager", manager];
  const first = runHash(args);
  const second = runHash(args);
  const changedTreasury = runHash(["--treasury", "0x3333333333333333333333333333333333333333", "--manager", manager]);
  const changedManager = runHash(["--treasury", treasury, "--manager", "0x4444444444444444444444444444444444444444"]);

  assert.equal(first.runtimeCodeHash, second.runtimeCodeHash);
  assert.match(first.runtimeCodeHash, /^0x[0-9a-f]{64}$/);
  assert.notEqual(first.runtimeCodeHash, changedTreasury.runtimeCodeHash);
  assert.notEqual(first.runtimeCodeHash, changedManager.runtimeCodeHash);
  assert.match(first.creationCodeHash, /^0x[0-9a-f]{64}$/);
  assert.equal(first.creationBytecodeBytes, 3281);
  assert.equal(first.chainId, 8453);
  assert.equal(first.runtimeBytecodeBytes, 2651);
});

test("runtime hash tool rejects missing or zero constructor addresses", () => {
  assert.throws(() => runHash(["--treasury", treasury]), /non-zero EVM address/);
  assert.throws(() => runHash(["--treasury", `0x${"0".repeat(40)}`, "--manager", manager]), /non-zero EVM address/);
});
