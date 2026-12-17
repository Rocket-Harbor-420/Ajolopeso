import { readFile } from "node:fs/promises";

// Only these public files may be served. Never expose the release directory.
const files = new Map([
  ...["index.html", "style.css", "dashboard-config.js", "dashboard.js"].map(name =>
    [`/products/merchant-toolkit/dashboard/${name}`, `../products/merchant-toolkit/dashboard/${name}`]),
  ...["index.html", "style.css", "checkout-config.js", "checkout.js", "checkout-helpers.js", "checkout-i18n.js"].map(name =>
    [`/products/merchant-toolkit/checkout/${name}`, `../products/merchant-toolkit/checkout/${name}`]),
  ["/sdk/payment-authorization.js", "../sdk/payment-authorization.js"],
  ["/sdk/vendor/qrcode-generator.mjs", "../sdk/vendor/qrcode-generator.mjs"],
]);
const types = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8" };
const securityHeaders = {
  "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};

export async function merchantWebAsset(method, pathname) {
  if (method !== "GET" && method !== "HEAD") return null;
  if (pathname === "/merchant" || pathname === "/checkout") {
    const section = pathname === "/merchant" ? "dashboard" : "checkout";
    return new Response(null, { status: 302, headers: { ...securityHeaders,
      location: `/products/merchant-toolkit/${section}/index.html` } });
  }
  const file = files.get(pathname);
  if (!file) return null;
  const bytes = await readFile(new URL(file, import.meta.url));
  const extension = pathname.split(".").at(-1);
  return new Response(method === "HEAD" ? null : bytes, { status: 200,
    headers: { ...securityHeaders, "content-type": types[extension], "content-length": String(bytes.length) } });
}
