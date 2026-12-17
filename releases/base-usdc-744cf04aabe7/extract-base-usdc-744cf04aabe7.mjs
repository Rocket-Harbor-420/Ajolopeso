import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const bundle = JSON.parse(await readFile(path.join(here, 'base-usdc-744cf04aabe7.bundle.json'), 'utf8'));
if (bundle.format !== 'ajolopeso-portable-release-v1' ||
    bundle.sourceTreeSha256 !== '744cf04aabe7e9430499de051a2dcdfded7c95413383eecffe1c458cc596e48d') throw new Error('Unexpected bundle');
const hash = value => createHash('sha256').update(value).digest('hex');
const source = JSON.parse(bundle.files['source-candidate.json']);
const release = JSON.parse(bundle.files['release-manifest.json']);
if (hash(JSON.stringify(source.files)) !== bundle.sourceTreeSha256 || release.sourceTreeSha256 !== bundle.sourceTreeSha256) throw new Error('Invalid index');
const index = new Map(source.files.map(entry => [entry.path, entry.sha256]));
const allowed = new Set([...release.files.map(entry => entry.path), 'source-candidate.json', 'release-manifest.json', 'README.md', 'verify-release.mjs']);
for (const [name, content] of Object.entries(bundle.files)) {
  if (!allowed.has(name) || path.isAbsolute(name) || name.includes(':')) throw new Error('Unexpected file');
  if (name.includes('\\') || name.split('/').some(part => !part || part === '.' || part === '..') || typeof content !== 'string') throw new Error('Invalid file');
}
for (const entry of release.files) {
  if (index.get(entry.path) !== entry.sha256 || hash(bundle.files[entry.path] ?? '') !== entry.sha256) throw new Error('Invalid runtime file: ' + entry.path);
}
const target = path.resolve(process.argv[2] ?? path.join(here, 'base-usdc-extracted'));
await mkdir(target);
for (const [name, content] of Object.entries(bundle.files)) {
  const file = path.join(target, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content, { flag: 'wx' });
}
console.log(JSON.stringify({ directory: target, runtimeFiles: release.files.length, sourceTreeSha256: bundle.sourceTreeSha256, deploymentApproved: false }));
