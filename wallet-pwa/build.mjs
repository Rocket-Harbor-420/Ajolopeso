import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL(".", import.meta.url);
const source = new URL("src/", root);
const output = new URL("dist/", root);

await mkdir(output, { recursive: true });
await build({
  entryPoints: [fileURLToPath(new URL("app.js", source))],
  bundle: true,
  format: "esm",
  target: ["es2022"],
  minify: true,
  sourcemap: false,
  outfile: fileURLToPath(new URL("app.js", output)),
});

for (const file of ["index.html", "style.css", "token.css", "dex.css", "manifest.webmanifest", "sw.js", "icon.svg", "THIRD_PARTY_LICENSES.md"]) {
  await copyFile(fileURLToPath(new URL(file, source)), fileURLToPath(new URL(file, output)));
}

console.log(`Built wallet PWA assets in ${fileURLToPath(output)}`);
