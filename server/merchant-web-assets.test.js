import test from "node:test";
import assert from "node:assert/strict";
import { merchantWebAsset } from "./merchant-web-assets.js";

test("serves the merchant and checkout browser dependency graph with restrictive headers", async () => {
  const paths = ["dashboard/index.html", "dashboard/style.css", "dashboard/dashboard-config.js", "dashboard/dashboard.js",
    "checkout/index.html", "checkout/style.css", "checkout/checkout-config.js", "checkout/checkout.js",
    "checkout/checkout-helpers.js", "checkout/checkout-i18n.js"].map(p => `/products/merchant-toolkit/${p}`);
  paths.push("/sdk/payment-authorization.js", "/sdk/vendor/qrcode-generator.mjs");
  for (const pathname of paths) {
    const response = await merchantWebAsset("GET", pathname);
    assert.equal(response.status, 200, pathname);
    assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.ok((await response.arrayBuffer()).byteLength > 0, pathname);
    const head = await merchantWebAsset("HEAD", pathname);
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    assert.equal(head.headers.get("content-length"), response.headers.get("content-length"));
  }
  assert.equal((await merchantWebAsset("GET", "/merchant")).headers.get("location"), "/products/merchant-toolkit/dashboard/index.html");
  assert.equal((await merchantWebAsset("GET", "/checkout")).headers.get("location"), "/products/merchant-toolkit/checkout/index.html");
  for (const pathname of ["/server/main.js", "/sdk/vendor/other.mjs", "/products/merchant-toolkit/dashboard/../private.js", "/.env"]) {
    assert.equal(await merchantWebAsset("GET", pathname), null);
  }
  assert.equal(await merchantWebAsset("POST", paths[0]), null);
});
