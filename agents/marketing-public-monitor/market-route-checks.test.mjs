import test from 'node:test';
import assert from 'node:assert/strict';
import { marketPages, validateMarketContent } from './market-route-checks.mjs';

test('checks both task forms and auction configuration', () => {
  for (const [path, markers] of marketPages.filter(([path]) => path.endsWith('.html'))) {
    assert.ok(validateMarketContent(path, 'Page unavailable', markers));
    assert.equal(validateMarketContent(path, markers.join(' '), markers), null);
  }
});

test('rejects invalid enabled auction configuration', () => {
  const path = '/subasta-agentes/auction-config.json';
  const config = { enabled: false, chainId: 8453, ajop: '0x' + '1'.repeat(40), usdc: '0x' + '2'.repeat(40) };
  assert.equal(validateMarketContent(path, JSON.stringify(config)), null);
  assert.ok(validateMarketContent(path, JSON.stringify({ ...config, enabled: true })));
  assert.equal(validateMarketContent(path, JSON.stringify({ ...config, enabled: true, auction: config.ajop, runtimeCodeHash: '0x' + '3'.repeat(64) })), null);
  assert.ok(validateMarketContent(path, 'not json'));
});
