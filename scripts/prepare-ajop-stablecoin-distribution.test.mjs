import test from 'node:test';
import assert from 'node:assert/strict';
import {keccak256} from 'viem';
import {buildPackage,validateConfig} from './prepare-ajop-stablecoin-distribution.mjs';

const addr=n=>'0x'+String(n).repeat(40);
const config={chainId:'8453',operator:addr(1),treasury:addr(2),owner:addr(3),unsoldRecipient:addr(4),
  usdc:addr(5),usdt:addr(6),usdcDecimals:6,usdtDecimals:6,startsAt:'1900000000',endsAt:'1900003600'};
test('rejects incomplete, secret-bearing, and conflicting inputs',()=>{
  assert.throws(()=>validateConfig({...config,privateKey:'not accepted'}));
  assert.throws(()=>validateConfig({...config,usdt:config.usdc}));
  assert.throws(()=>validateConfig({...config,treasury:config.usdc}));
  assert.throws(()=>validateConfig({...config,endsAt:config.startsAt}));
  assert.throws(()=>validateConfig({...config,usdcDecimals:19}));
});
test('builds reproducible unsigned creation data and a matching manifest',()=>{
  const {manifest,transaction}=buildPackage(config);
  assert.equal(manifest.status,'unsigned-review-only');
  assert.equal(manifest.creationDataKeccak256,keccak256(transaction.data));
  assert.equal(manifest.maxSupply,(42_000_000_000_000n*10n**18n).toString());
  assert.equal(transaction.chainId,'8453');assert.equal(transaction.value,'0x0');
  assert.equal('nonce' in transaction,false);assert.equal('signature' in transaction,false);
});
