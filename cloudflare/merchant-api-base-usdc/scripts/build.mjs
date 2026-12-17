import { cp, mkdir } from "node:fs/promises";

await mkdir("dist/server", { recursive: true });
await mkdir("dist/.openai", { recursive: true });
await cp("drizzle", "dist/drizzle", { recursive: true, force: true });
await cp("src", "dist/server", { recursive: true, force: true });
await cp(".openai/hosting.json", "dist/.openai/hosting.json", { force: true });
await cp("vendor/THIRD_PARTY_LICENSES.txt", "dist/THIRD_PARTY_LICENSES.txt", { force: true });
process.stdout.write("Worker bundle copied to dist/server/index.js\n");
