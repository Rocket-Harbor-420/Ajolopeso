import test from 'node:test';
import assert from 'node:assert/strict';
import { baseUsdcUnits, fundingSteps, sources } from './funding-route-plan.mjs';
import { readSaleQuote, deployment } from './funding-route-quote.mjs';
import { keccak256 } from 'viem';

test('accepts exact USDC units without rounding or unsupported routes', () => {
  assert.equal(baseUsdcUnits('10.25'),10250000n);
  for (const value of ['0','1e3','-1','0.000001','1.0000001','01','']) assert.throws(()=>baseUsdcUnits(value));
  assert.equal(fundingSteps('base').length,3);
  for (const source of Object.keys(sources).filter(s=>s!=='base')) assert.equal(fundingSteps(source).length,4);
  for (const source of ['unknown','__proto__','constructor']) assert.throws(()=>fundingSteps(source));
});

test('rejects mismatched network and invalid amounts before reading the sale', async () => {
  await assert.rejects(readSaleQuote({getChainId:async()=>1},4n),/network/);
  await assert.rejects(readSaleQuote({},1n),/amount/);
});

test('rejects missing finalized blocks and mismatched deployed code', async () => {
  const client = {getChainId:async()=>8453,getBlock:async()=>({number:deployment.deploymentBlock,hash:'0x1234'}),getBytecode:async()=> '0x1234'};
  await assert.rejects(readSaleQuote({...client,getBlock:async()=>({})},4n),/Finalized/);
  await assert.rejects(readSaleQuote({...client,getBlock:async()=>({number:1n,hash:'0x1234'})},4n),/predates/);
  await assert.rejects(readSaleQuote(client,4n),/code mismatch/);
  assert.notEqual(keccak256('0x1234'),deployment.saleCodeHash);
});
