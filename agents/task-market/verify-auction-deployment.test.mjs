import test from 'node:test';
import assert from 'node:assert/strict';
import { getContractAddress, keccak256, decodeFunctionData, parseAbi } from 'viem';
import { verifyDeployment } from './verify-auction-deployment.mjs';

const from = '0x1111111111111111111111111111111111111111';
const guardian = '0x2222222222222222222222222222222222222222';
const token = '0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B';
const usdc = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const sale = '0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6';
const zero = '0x0000000000000000000000000000000000000000';
const hash = '0x'+'aa'.repeat(32), blockHash = '0x'+'bb'.repeat(32), finalHash = '0x'+'cc'.repeat(32);
const creation = '0x1234', auctionCode = '0x6000', tokenCode = '0x6001', saleCode = '0x6002', usdcCode = '0x6003';
const auction = getContractAddress({from,nonce:13n});
const expected = {creationHash:keccak256(creation),runtimeHash:keccak256(auctionCode),
  tokenHash:keccak256(tokenCode),saleHash:keccak256(saleCode)};

function client(overrides={}) {
  return {
    async getChainId() { return 8453; },
    async getTransactionReceipt() { return {status:'success',contractAddress:auction,transactionHash:hash,blockNumber:100n,blockHash}; },
    async getTransaction() { return {hash,from,to:null,value:0n,chainId:8453,nonce:13,input:creation,blockNumber:100n,blockHash}; },
    async getBlock({blockTag,blockNumber}) { return blockTag === 'finalized' ? {number:110n,hash:finalHash} :
      {number:blockNumber,hash:blockNumber === 100n ? blockHash : finalHash}; },
    async getBytecode({address}) { return ({[auction.toLowerCase()]:auctionCode,[token.toLowerCase()]:tokenCode,
      [usdc.toLowerCase()]:usdcCode,[sale.toLowerCase()]:saleCode})[address.toLowerCase()]; },
    async readContract({functionName}) { return ({ajop:token,usdc,sale,guardian,pendingGuardian:zero,
      intakePaused:true,token,USDC:usdc})[functionName]; },
    ...overrides,
  };
}
test('verifies finalized creation, exact code, dependencies and paused guardian with two providers',async () => {
  const result = await verifyDeployment({clients:[client(),client()],hash,guardian,expected});
  assert.equal(result.candidateConfig.auction,auction);
  assert.equal(result.candidateConfig.enabled,false);
  assert.equal(result.intakePaused,true);
  assert.equal(result.signed,false);
  assert.equal(result.activationCall.requiresSeparateApproval,true);
  assert.deepEqual(decodeFunctionData({abi:parseAbi(['function setIntakePaused(bool paused)']),data:result.activationCall.data}),
    {functionName:'setIntakePaused',args:[false]});
});
test('rejects unfinalized, wrong chain, wrong creation and active intake',async () => {
  const cases = [
    {async getChainId() { return 1; }},
    {async getBlock() { return {number:99n,hash:finalHash}; }},
    {async getTransaction() { return {hash,from,to:null,value:0n,chainId:8453,nonce:13,input:'0x9999',blockNumber:100n,blockHash}; }},
    {async readContract({functionName}) { return functionName === 'intakePaused' ? false :
      ({ajop:token,usdc,sale,guardian,pendingGuardian:zero,token,USDC:usdc})[functionName]; }},
  ];
  for (const overrides of cases) await assert.rejects(verifyDeployment({clients:[client(),client(overrides)],hash,guardian,expected}));
});
test('rejects disagreement on finalized block, token code and guardian',async () => {
  const wrongBlock = client({async getBlock({blockTag,blockNumber}) {
    return {number:blockTag ? 110n : blockNumber,hash:blockNumber === 100n ? blockHash : hash};
  }});
  await assert.rejects(verifyDeployment({clients:[client(),wrongBlock],hash,guardian,expected}));
  const wrongCode = client({async getBytecode({address}) { return address.toLowerCase() === usdc.toLowerCase() ? '0x6004' : client().getBytecode({address}); }});
  await assert.rejects(verifyDeployment({clients:[client(),wrongCode],hash,guardian,expected}));
  await assert.rejects(verifyDeployment({clients:[client(),client()],hash,guardian:from,expected}));
});
