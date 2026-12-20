import test from 'node:test';
import assert from 'node:assert/strict';
import { configuredRpcUrls, selectHealthyRpcPair } from '../src/lib/rpc-quorum.js';

const env = {
  BASE_MAINNET_RPC_URL: 'https://one.example/rpc',
  BASE_MAINNET_RPC_FALLBACK_URL: 'https://two.example/rpc',
  BASE_MAINNET_RPC_SECOND_FALLBACK_URL: 'https://three.example/rpc',
};

test('a third provider is opt-in and must use a distinct HTTPS origin', () => {
  assert.deepEqual(configuredRpcUrls({ ...env, BASE_MAINNET_RPC_SECOND_FALLBACK_URL: '' }),
    [env.BASE_MAINNET_RPC_URL, env.BASE_MAINNET_RPC_FALLBACK_URL]);
  assert.equal(configuredRpcUrls({ ...env, BASE_MAINNET_RPC_SECOND_FALLBACK_URL: 'https://one.example/other' }), null);
  assert.equal(configuredRpcUrls({ ...env, BASE_MAINNET_RPC_SECOND_FALLBACK_URL: 'http://three.example' }), null);
  assert.equal(configuredRpcUrls({ ...env, BASE_MAINNET_RPC_URL: '' }), null);
});

test('selects exactly two healthy providers or fails closed', () => {
  const urls = configuredRpcUrls(env);
  assert.deepEqual(selectHealthyRpcPair(urls, [{ healthy: false }, { healthy: true }, { healthy: true }]), urls.slice(1));
  assert.deepEqual(selectHealthyRpcPair(urls, [{ healthy: true }, { healthy: true }, { healthy: true }]), urls.slice(0, 2));
  assert.equal(selectHealthyRpcPair(urls, [{ healthy: true }, { healthy: false }, { healthy: false }]), null);
  assert.equal(selectHealthyRpcPair(urls, [{ healthy: true }]), null);
  assert.equal(selectHealthyRpcPair(null, []), null);
});
