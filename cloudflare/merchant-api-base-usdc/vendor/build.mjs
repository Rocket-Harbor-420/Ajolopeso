import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { readFile, writeFile } from "node:fs/promises";

const here = dirname(fileURLToPath(import.meta.url));
const result = await build({
  stdin: { contents: "export { verifyMessage } from 'viem';", resolveDir: here, sourcefile: "verify-message.js" },
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  legalComments: "eof",
  metafile: true,
  absWorkingDir: here,
  outfile: resolve(here, "../src/lib/verify-message-bundle.js"),
});

const packages = new Map();
for (const input of Object.keys(result.metafile.inputs)) {
  if (!input.includes("node_modules/")) continue;
  let directory = dirname(resolve(here, input));
  while (directory.includes("node_modules")) {
    try {
      const metadata = JSON.parse(await readFile(resolve(directory, "package.json"), "utf8"));
      if (metadata.name && metadata.version) {
        if (!packages.has(metadata.name)) {
          let license = "";
          for (const filename of ["LICENSE", "LICENSE.md", "LICENSE.txt", "license", "LICENSE-MIT"]) {
            try { license = await readFile(resolve(directory, filename), "utf8"); break; } catch {}
          }
          if (!license) throw new Error(`Missing license for ${metadata.name}`);
          packages.set(metadata.name, `${metadata.name} ${metadata.version}\n${license}`);
        }
        break;
      }
    } catch (error) { if (error.code !== "ENOENT") throw error; }
    directory = dirname(directory);
  }
}
await writeFile(resolve(here, "THIRD_PARTY_LICENSES.txt"), [...packages.values()].sort().join("\n\n--------------------\n\n"));
