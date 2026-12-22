import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import solc from 'solc';
import { createRequire } from 'node:module';
import { createPublicClient, createWalletClient, custom, keccak256, toHex } from 'viem';
import { foundry } from 'viem/chains';
import { auctionAbi as webAbi, opening as webOpening, action as webAction } from './web/market.mjs';
const require = createRequire(process.env.GANACHE_ROOT ? `${process.env.GANACHE_ROOT}/package.json` : import.meta.url);
const ganache = require('ganache');

function compile() {
  const sources = Object.fromEntries(['agents/task-market/contracts/AjopTaskAuction.sol','agents/task-market/fixtures/TaskAuctionMocks.sol']
    .map(p => [p, { content: fs.readFileSync(p, 'utf8') }]));
  const input = { language:'Solidity', sources, settings:{ evmVersion:'shanghai', optimizer:{enabled:true,runs:200},
    outputSelection:{'*':{'*':['abi','evm.bytecode.object']}} } };
  const output = JSON.parse(solc.compile(JSON.stringify(input), { import(name) {
    if (!/^@openzeppelin\/contracts\/[\w/.-]+\.sol$/.test(name) || name.includes('..')) return {error:'Unexpected import'};
    try { return {contents:fs.readFileSync(`node_modules/${name}`,'utf8')}; } catch { return {error:'Missing import'}; }
  } }));
  const errors = (output.errors ?? []).filter(e => e.severity === 'error');
  assert.deepEqual(errors.map(e => e.formattedMessage), []);
  return { auction:output.contracts['agents/task-market/contracts/AjopTaskAuction.sol'].AjopTaskAuction,
    ...output.contracts['agents/task-market/fixtures/TaskAuctionMocks.sol'] };
}
const artifacts = compile();
const hash = keccak256(toHex('public task terms'));

async function fixture(activate = true) {
  const provider = ganache.provider({logging:{quiet:true}, chain:{hardfork:'shanghai',chainId:foundry.id}, wallet:{totalAccounts:5}});
  const client = createPublicClient({transport:custom(provider)});
  const wallet = createWalletClient({chain:foundry,transport:custom(provider)});
  const accounts = await wallet.getAddresses();
  async function tx(address, artifact, method, args, account=accounts[0]) {
    const h = await wallet.writeContract({address,abi:artifact.abi,functionName:method,args,account,gas:8_000_000n});
    const receipt = await client.waitForTransactionReceipt({hash:h});
    assert.equal(receipt.status,'success',`${method} reverted`);
    return receipt;
  }
  async function deploy(artifact, args=[]) {
    const h = await wallet.deployContract({abi:artifact.abi,bytecode:`0x${artifact.evm.bytecode.object}`,args,account:accounts[0],gas:8_000_000n});
    const r = await client.waitForTransactionReceipt({hash:h});
    assert.equal(r.status,'success');
    return r.contractAddress;
  }
  const ajop = await deploy(artifacts.TaskMockToken,['AJOP']);
  const usdc = await deploy(artifacts.TaskMockToken,['USDC']);
  const sale = await deploy(artifacts.TaskMockSale,[ajop,usdc]);
  const auction = await deploy(artifacts.auction,[ajop,usdc,sale]);
  if (activate) await tx(auction,artifacts.auction,'setIntakePaused',[false]);
  const read = (address,artifact,method,args=[]) => client.readContract({address,abi:artifact.abi,functionName:method,args});
  const now = async () => (await client.getBlock()).timestamp;
  const advance = async n => { await provider.request({method:'evm_increaseTime',params:[Number(n)]}); await provider.request({method:'evm_mine',params:[]}); };
  const simulate = (method,args,account=accounts[0]) => client.simulateContract({address:auction,abi:artifacts.auction.abi,functionName:method,args,account});
  return {provider,accounts,tx,read,now,advance,simulate,ajop,usdc,sale,auction};
}

test('intake starts paused, guardian transfer requires acceptance, and settlement stays available', async () => {
  const f = await fixture(false);
  try {
    const {accounts:a,tx,read,now,advance,simulate,ajop,auction} = f;
    const abi = artifacts.auction, token = artifacts.TaskMockToken;
    assert.equal(await read(auction,abi,'intakePaused'),true);
    assert.equal(await read(auction,abi,'guardian'),a[0]);
    const deadline = await now() + 7200n, args = [100n,a[2],hash,deadline,3600n];
    await assert.rejects(simulate('open',args));
    await assert.rejects(simulate('setIntakePaused',[false],a[1]));
    await tx(auction,abi,'proposeGuardian',[a[1]]);
    await assert.rejects(simulate('acceptGuardian',[],a[2]));
    await tx(auction,abi,'acceptGuardian',[],a[1]);
    await assert.rejects(simulate('setIntakePaused',[false],a[0]));
    await tx(auction,abi,'setIntakePaused',[false],a[1]);
    await tx(ajop,token,'mint',[a[0],100n]);
    await tx(ajop,token,'approve',[auction,100n]);
    await tx(auction,abi,'open',args);
    await tx(auction,abi,'bid',[1n,80n],a[3]);
    await tx(auction,abi,'setIntakePaused',[true],a[1]);
    await assert.rejects(simulate('open',args));
    await advance(7300);
    await tx(auction,abi,'assign',[1n,a[3]]);
    await tx(auction,abi,'submit',[1n,hash],a[3]);
    await tx(auction,abi,'accept',[1n]);
    await tx(auction,abi,'withdraw',[],a[3]);
    await tx(auction,abi,'withdraw',[],a[0]);
    assert.equal(await read(ajop,token,'balanceOf',[auction]),0n);
  } finally { await f.provider.disconnect(); }
});

test('USDC conversion funds an auction, awards a bid and releases surplus and payment', async () => {
  const f = await fixture();
  try {
    const {accounts:a,tx,read,now,advance,simulate,usdc,ajop,sale,auction} = f;
    const token = artifacts.TaskMockToken, auctionAbi = artifacts.auction;
    await tx(usdc,token,'mint',[a[0],1000n]);
    await tx(usdc,token,'approve',[auction,1000n]);
    const deadline = await now() + 7200n;
    await assert.rejects(simulate('openWithUsdc',[1000n,100001n,deadline,a[2],hash,deadline,3600n]));
    await tx(auction,auctionAbi,'openWithUsdc',[1000n,100000n,deadline,a[2],hash,deadline,3600n]);
    assert.equal(await read(usdc,token,'balanceOf',[sale]),1000n);
    assert.equal(await read(ajop,token,'balanceOf',[auction]),100000n);
    await tx(auction,auctionAbi,'bid',[1n,60000n],a[1]);
    await assert.rejects(simulate('bid',[1n,60000n],a[1]));
    await assert.rejects(simulate('assign',[1n,a[1]]));
    await advance(7300);
    await tx(auction,auctionAbi,'assign',[1n,a[1]]);
    assert.equal(await read(auction,auctionAbi,'credits',[a[0]]),40000n);
    await tx(auction,auctionAbi,'submit',[1n,hash],a[1]);
    await tx(auction,auctionAbi,'accept',[1n]);
    await tx(auction,auctionAbi,'withdraw',[],a[1]);
    await tx(auction,auctionAbi,'withdraw',[],a[0]);
    assert.equal(await read(ajop,token,'balanceOf',[a[1]]),60000n);
    assert.equal(await read(ajop,token,'balanceOf',[a[0]]),40000n);
    assert.equal(await read(ajop,token,'balanceOf',[auction]),0n);
    await assert.rejects(simulate('withdraw',[],a[1]));
  } finally { await f.provider.disconnect(); }
});

test('expiry and disputes conserve escrow and enforce authority', async () => {
  const f = await fixture();
  try {
    const {accounts:a,tx,read,now,advance,simulate,ajop,auction} = f;
    const token = artifacts.TaskMockToken, abi = artifacts.auction;
    await tx(ajop,token,'mint',[a[0],300n]);
    await tx(ajop,token,'approve',[auction,300n]);
    const deadline = await now() + 7200n;
    for (let i=0;i<3;i++) await tx(auction,abi,'open',[100n,a[2],hash,deadline,3600n]);
    for (const id of [1n,2n]) await tx(auction,abi,'bid',[id,80n],a[1]);
    await advance(7300);
    for (const id of [1n,2n]) await tx(auction,abi,'assign',[id,a[1]]);
    await tx(auction,abi,'submit',[1n,hash],a[1]);
    await tx(auction,abi,'dispute',[1n]);
    await assert.rejects(simulate('resolve',[1n,80n],a[0]));
    await assert.rejects(simulate('resolve',[1n,81n],a[2]));
    await advance(8*86400);
    for (const id of [1n,2n,3n]) await tx(auction,abi,'expire',[id],a[3]);
    assert.equal(await read(auction,abi,'credits',[a[1]]),40n);
    assert.equal(await read(auction,abi,'credits',[a[0]]),260n);
    await assert.rejects(simulate('expire',[1n]));
  } finally { await f.provider.disconnect(); }
});

test('web interface ABI opens, reads and bids on the compiled auction', async () => {
  const f = await fixture();
  try {
    const {accounts:a,tx,read,now,ajop,auction} = f;
    const token = artifacts.TaskMockToken, web = {abi:webAbi};
    await tx(ajop,token,'mint',[a[0],10n**18n]);
    await tx(ajop,token,'approve',[auction,10n**18n]);
    const timestamp = await now();
    const open = webOpening({asset:'ajop',amount:'1',resolver:a[2],termsHash:hash,
      deadline:timestamp+7200n,workHours:2,now:timestamp});
    await tx(auction,web,open.functionName,open.args);
    const task = await read(auction,web,'tasks',[1n]);
    assert.equal(task[3],10n**18n); assert.equal(task[8],hash); assert.equal(task[10],1);
    const bid = webAction('bid',{id:'1',amount:'0.5'});
    const receipt = await tx(auction,web,bid.functionName,bid.args,a[1]);
    assert.equal(receipt.logs.length,1);
    assert.equal(await read(auction,artifacts.auction,'bids',[1n,a[1]]),5n*10n**17n);
  } finally { await f.provider.disconnect(); }
});
