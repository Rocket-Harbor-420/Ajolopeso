import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const list = JSON.parse(await readFile(new URL('./ajop.base.tokenlist.json', import.meta.url), 'utf8'));
const evidence = JSON.parse(await readFile(new URL('../docs/launch/ajop-market-evidence-20261222.json', import.meta.url), 'utf8'));

test('list identifies the verified Base token', () => {
  assert.equal(list.tokens.length, 1);
  const [token] = list.tokens;
  assert.equal(token.chainId, evidence.chainId);
  assert.equal(token.address, evidence.addresses.token);
  assert.equal(token.name, 'Ajolopeso');
  assert.equal(token.symbol, 'AJOP');
  assert.equal(token.decimals, 18);
  assert.equal(new URL(token.logoURI).protocol, 'https:');
});

test('list has a valid version and timestamp', () => {
  assert.deepEqual(list.version, { major: 1, minor: 0, patch: 0 });
  assert.equal(new Date(list.timestamp).toISOString(), list.timestamp);
});
