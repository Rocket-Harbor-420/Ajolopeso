import test from "node:test";
import assert from "node:assert/strict";
import { ARBITRUM_SEPOLIA_CHAIN_ID, encodeTransfer, fromAtomicAmount, isAddress, toAtomicAmount } from "./ajolopeso-pay.js";

test("targets Arbitrum Sepolia for the prototype", () => {
  assert.equal(ARBITRUM_SEPOLIA_CHAIN_ID, 421614);
});

test("converts AJOP display amounts into exact 18-decimal units", () => {
  assert.equal(toAtomicAmount("1", 18), 1_000_000_000_000_000_000n);
  assert.equal(toAtomicAmount("0.000000000000000001", 18), 1n);
  assert.equal(toAtomicAmount("12.3400", 4), 123400n);
});

test("formats exact atomic order amounts without floating point", () => {
  assert.equal(fromAtomicAmount("1234500", 6), "1.2345");
  assert.equal(fromAtomicAmount("1000000", 6), "1");
  assert.equal(fromAtomicAmount("1", 18), "0.000000000000000001");
  assert.throws(() => fromAtomicAmount("0", 6), /greater than zero/);
  assert.throws(() => fromAtomicAmount("1.2", 6), /invalid token amount/);
});

test("rejects invalid, over-precision, and zero amounts", () => {
  assert.throws(() => toAtomicAmount("0", 18), /greater than zero/);
  assert.throws(() => toAtomicAmount("1e3", 18), /positive decimal/);
  assert.throws(() => toAtomicAmount("1.001", 2), /decimal places/);
  assert.throws(() => toAtomicAmount("-1", 18), /positive decimal/);
});

test("encodes a standard ERC-20 transfer call", () => {
  const recipient = "0x000000000000000000000000000000000000dEaD";
  const data = encodeTransfer(recipient, 1n);
  assert.equal(data.slice(0, 10), "0xa9059cbb");
  assert.equal(data.length, 138);
  assert.equal(data.slice(10, 74), recipient.slice(2).toLowerCase().padStart(64, "0"));
  assert.equal(data.slice(74), "0".repeat(63) + "1");
});

test("validates 20-byte EVM addresses", () => {
  assert.equal(isAddress("0x000000000000000000000000000000000000dEaD"), true);
  assert.equal(isAddress("0x1234"), false);
  assert.equal(isAddress("not-an-address"), false);
});
