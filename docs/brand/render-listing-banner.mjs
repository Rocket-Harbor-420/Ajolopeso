import { readFile, writeFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';

const source = await readFile(new URL('./ajolopeso-listing-banner.svg', import.meta.url));
const image = new Resvg(source).render();
await writeFile(new URL('./ajolopeso-listing-banner.png', import.meta.url), image.asPng());
