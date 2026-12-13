import assert from "node:assert/strict";
import test from "node:test";
import { BASE_USDC_ADDRESS, encodeErc20Transfer, formatTokenAmount } from "../products/merchant-toolkit/checkout/checkout-helpers.js";
import qrcode from "./vendor/qrcode-generator.mjs";

test("merchant checkout encodes exact ERC-20 transfer calldata", () => {
  const recipient = "0x2222222222222222222222222222222222222222";
  const amount = "2500000";
  const data = encodeErc20Transfer(recipient, amount);
  assert.equal(data.length, 138);
  assert.equal(data.slice(0, 10), "0xa9059cbb");
  assert.equal(data.slice(34, 74), recipient.slice(2));
  assert.equal(BigInt(`0x${data.slice(74)}`), 2500000n);
  assert.equal(BASE_USDC_ADDRESS, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
});

test("merchant checkout formats USDC base units without floating point", () => {
  assert.equal(formatTokenAmount("2500000", 6), "2.5");
  assert.equal(formatTokenAmount("1000000", 6), "1");
  assert.equal(formatTokenAmount("1", 6), "0.000001");
});

test("merchant checkout QR encodes a scoped order URL as SVG", () => {
  const url = "https://checkout.example/pay#orderId=123e4567-e89b-42d3-a456-426614174000&token=scoped_customer_token_0123456789";
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const svg = qr.createSvgTag(4, 12, "Enlace de pago Ajolopeso");
  assert.match(svg, /^<svg /);
  assert.match(svg, /Enlace de pago Ajolopeso/);
  assert.match(svg, /<path d=/);
});

test("merchant checkout rejects invalid recipients, amounts and decimal metadata", () => {
  assert.throws(() => encodeErc20Transfer("0x1234", "1000000"), /recipient/);
  assert.throws(() => encodeErc20Transfer("0x2222222222222222222222222222222222222222", "0"), /positive integer/);
  assert.throws(() => encodeErc20Transfer("0x2222222222222222222222222222222222222222", "1.0"), /positive integer/);
  assert.throws(() => formatTokenAmount("1", 50), /decimals/);
});
