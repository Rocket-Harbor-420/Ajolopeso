import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderCmcLogo } from './render-cmc-logo.mjs';

test('CMC logo is reproducible and has a 200 × 200 RGBA PNG header', async () => {
  const png = await readFile(new URL('./ajolopeso-cmc-200.png', import.meta.url));
  assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(png.readUInt32BE(16), 200);
  assert.equal(png.readUInt32BE(20), 200);
  assert.equal(png[25], 6);
  assert.deepEqual(png, await renderCmcLogo());
});
