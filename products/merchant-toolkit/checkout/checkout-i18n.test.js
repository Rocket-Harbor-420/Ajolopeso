import test from "node:test";
import assert from "node:assert/strict";
import { applyCheckoutLanguage, checkoutMessage, chooseCheckoutLanguage } from "./checkout-i18n.js";

test("selects explicit checkout language before browser preference", () => {
  assert.equal(chooseCheckoutLanguage("?lang=en", "es-MX"), "en");
  assert.equal(chooseCheckoutLanguage("?lang=es", "en-US"), "es");
  assert.equal(chooseCheckoutLanguage("", "en-US"), "en");
  assert.equal(chooseCheckoutLanguage("", "es-MX"), "es");
  assert.equal(chooseCheckoutLanguage("?lang=fr", "fr-FR"), "es");
});

test("translates payment states and interpolates confirmation progress", () => {
  assert.equal(checkoutMessage("en", "status.paused"), "Payments are paused by the merchant. Do not send funds; contact the merchant who created this order.");
  assert.equal(checkoutMessage("en", "tx.pending", { confirmations: 2, required: 5 }), "Payment submitted; confirmations 2/5.");
  assert.match(checkoutMessage("en", "tx.rpc.disagreement"), /do not send another transfer/i);
  assert.match(checkoutMessage("es", "tx.rpc.disagreement"), /no envíes otra transferencia/i);
  assert.equal(checkoutMessage("es", "missing.key"), "missing.key");
});

test("applies translated text, attributes, and document language", () => {
  const textNode = { dataset: { i18n: "pay" }, textContent: "" };
  const feeNode = { dataset: { i18n: "fee.initial" }, textContent: "" };
  const imageNode = { dataset: { i18nAttr: "alt:qr.alt" }, setAttribute(name, value) { this[name] = value; } };
  const root = {
    documentElement: { lang: "es" },
    querySelectorAll(selector) { return selector === "[data-i18n]" ? [textNode, feeNode] : [imageNode]; },
  };
  applyCheckoutLanguage("en", root);
  assert.equal(root.documentElement.lang, "en");
  assert.equal(textNode.textContent, "Connect wallet and pay");
  assert.equal(feeNode.textContent, "Calculated before opening your wallet");
  assert.match(imageNode.alt, /limited access to this order/);
});
