import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import test from 'node:test';
import solc from 'solc';
import {createPublicClient,createWalletClient,defineChain,encodeDeployData,http} from 'viem';

// Only an ephemeral loopback chain is accepted. No external RPC or keys are used.
const require=createRequire(import.meta.url);
const ganache=require(process.env.AJOP_GANACHE_MODULE || 'ganache');
const mock=`// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;
import {ERC20} from '@openzeppelin/contracts/token/ERC20/ERC20.sol';
contract Stable is ERC20 {
 uint8 private immutable precision;
 bool public fee;
 constructor(uint8 d) ERC20('Test','TEST') { precision=d; }
 function decimals() public view override returns(uint8) { return precision; }
 function mint(address to,uint256 amount) external { _mint(to,amount); }
 function setFee(bool value) external { fee=value; }
 function _update(address from,address to,uint256 amount) internal override {
  if(fee && from!=address(0) && to!=address(0) && amount>0) { super._update(from,address(0),1); amount--; }
  super._update(from,to,amount);
 }
}`;
const input={language:'Solidity',sources:{
  'Distribution.sol':{content:readFileSync('src/production/AjopStablecoinDistribution.sol','utf8')},
  'Stable.sol':{content:mock}},settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
const output=JSON.parse(solc.compile(JSON.stringify(input),{import:name=>{
  try{return {contents:readFileSync(path.join(process.cwd(),'node_modules',name),'utf8')}}catch{return {error:`Missing ${name}`}}
}}));
const errors=(output.errors||[]).filter(e=>e.severity==='error');
assert.equal(errors.length,0,errors.map(e=>e.formattedMessage).join('\n'));
const sale=output.contracts['Distribution.sol'].AjopStablecoinDistribution,stable=output.contracts['Stable.sol'].Stable;

await test('fixed supply distribution safeguards on an isolated chain',async t=>{
  const server=ganache.server({chain:{chainId:31337,hardfork:'shanghai'},logging:{quiet:true}});
  await server.listen(0,'127.0.0.1');
  try {
    const url=`http://127.0.0.1:${server.address().port}`;
    const chain=defineChain({id:31337,name:'Local only',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:{default:{http:[url]}}});
    const client=createPublicClient({chain,transport:http(url)});
    assert.equal(await client.getChainId(),31337);
    const [owner,operator,treasury,buyer,reserve,nextOwner]=await client.request({method:'eth_accounts'});
    const wallet=account=>createWalletClient({account,chain,transport:http(url)});
    const deploy=async(artifact,args)=>{
      const h=await wallet(owner).deployContract({abi:artifact.abi,bytecode:`0x${artifact.evm.bytecode.object}`,args,gas:8_000_000n});
      const r=await client.waitForTransactionReceipt({hash:h});assert.equal(r.status,'success');return r.contractAddress;
    };
    const write=async(account,address,abi,functionName,args=[])=>{
      const h=await wallet(account).writeContract({address,abi,functionName,args,gas:2_000_000n});
      const r=await client.waitForTransactionReceipt({hash:h});assert.equal(r.status,'success');
    };
    const read=(address,abi,functionName,args=[])=>client.readContract({address,abi,functionName,args});
    const usdc=await deploy(stable,[6]),usdt=await deploy(stable,[18]);
    const now=(await client.getBlock()).timestamp;
    const config={chainId:31337n,operator,treasury,owner,unsoldRecipient:reserve,usdc,usdt,usdcDecimals:6,usdtDecimals:18,startsAt:now+60n,endsAt:now+120n};
    await t.test('rejects wrong chain, payment precision and invalid windows',async()=>{
      const simulateDeploy=changes=>client.call({account:owner,data:encodeDeployData({abi:sale.abi,bytecode:'0x'+sale.evm.bytecode.object,args:[{...config,...changes}]})});
      for(const changes of [{chainId:1n},{usdcDecimals:18},{usdt:usdc},{startsAt:now},{endsAt:now+59n},{treasury:usdc}]) {
        await assert.rejects(simulateDeploy(changes));
      }
    });
    const token=await deploy(sale,[config]);
    const simulate=(account,functionName,args=[])=>client.simulateContract({address:token,abi:sale.abi,account,functionName,args});
    const unit=10n**18n,total=42_000_000_000_000n*unit;
    await t.test('allocation, pause, time gate and two-step ownership',async()=>{
      assert.equal(await read(token,sale.abi,'totalSupply'),total);
      assert.equal(await read(token,sale.abi,'balanceOf',[operator]),total/20n);
      assert.equal(await read(token,sale.abi,'balanceOf',[token]),total*19n/20n);
      assert.equal(await read(token,sale.abi,'paused'),true);
      await assert.rejects(simulate(owner,'unpause'));
      await assert.rejects(simulate(buyer,'recoverUnsold'));
      await assert.rejects(simulate(buyer,'pause'));
      await assert.rejects(simulate(owner,'renounceOwnership'));
      await write(owner,token,sale.abi,'transferOwnership',[nextOwner]);
      assert.equal((await read(token,sale.abi,'owner')).toLowerCase(),owner.toLowerCase());
      await assert.rejects(simulate(buyer,'acceptOwnership'));
      await write(nextOwner,token,sale.abi,'acceptOwnership');
      await assert.rejects(simulate(owner,'unpause'));
    });
    await client.request({method:'evm_increaseTime',params:[61]});await client.request({method:'evm_mine',params:[]});
    await write(nextOwner,token,sale.abi,'unpause');
    await t.test('both assets, exact treasury receipt and fee-token rejection',async()=>{
      assert.equal(await read(token,sale.abi,'quote',[usdc,100n*unit]),1_000_000n);
      assert.equal(await read(token,sale.abi,'quote',[usdt,100n*unit]),unit);
      for(const [asset,payment] of [[usdc,2_000_000n],[usdt,2n*unit]]) {
        await write(owner,asset,stable.abi,'mint',[buyer,payment]);
        await write(buyer,asset,stable.abi,'approve',[token,payment]);
        await write(buyer,token,sale.abi,'buy',[asset,200n*unit,payment]);
        assert.equal(await read(asset,stable.abi,'balanceOf',[treasury]),payment);
      }
      assert.equal(await read(token,sale.abi,'sold'),400n*unit);
      await write(owner,usdc,stable.abi,'mint',[buyer,1_000_000n]);
      await write(buyer,usdc,stable.abi,'approve',[token,1_000_000n]);
      await write(owner,usdc,stable.abi,'setFee',[true]);
      await assert.rejects(simulate(buyer,'buy',[usdc,100n*unit,1_000_000n]));
      assert.equal(await read(token,sale.abi,'sold'),400n*unit);
      await assert.rejects(simulate(treasury,'buy',[usdc,unit,1_000_000n]));
      await assert.rejects(simulate(buyer,'buy',[owner,unit,1_000_000n]));
    });
    await client.request({method:'evm_increaseTime',params:[61]});await client.request({method:'evm_mine',params:[]});
    await t.test('expiry prevents buys and recovery goes only to the fixed recipient',async()=>{
      await assert.rejects(simulate(buyer,'buy',[usdc,unit,1_000_000n]));
      await assert.rejects(simulate(nextOwner,'unpause'));
      await write(buyer,token,sale.abi,'recoverUnsold');
      assert.equal(await read(token,sale.abi,'balanceOf',[reserve]),total*19n/20n-400n*unit);
      assert.equal(await read(token,sale.abi,'balanceOf',[token]),0n);
      assert.equal(await read(token,sale.abi,'closed'),true);
      await write(buyer,token,sale.abi,'recoverUnsold');
    });
  } finally {await server.close()}
});
