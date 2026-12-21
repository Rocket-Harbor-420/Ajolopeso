import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const source = new URL('./ajolopeso-icon.svg', import.meta.url);
const output = new URL('./ajolopeso-cmc-200.png', import.meta.url);
export async function renderCmcLogo() {
  return new Resvg(await readFile(source), { fitTo: { mode: 'width', value: 200 } }).render().asPng();
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await writeFile(output, await renderCmcLogo());
}
