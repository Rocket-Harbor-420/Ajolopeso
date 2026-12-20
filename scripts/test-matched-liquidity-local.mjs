import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import solc from 'solc';
import { decodeFunctionResult, encodeDeployData, encodeFunctionData, getAddress, keccak256 } from 'viem';
import { compileProgressive } from './prepare-ajop-progressive-deployment.mjs';
import { prepareCoordinatorLaunch } from './prepare-ajop-coordinator-launch.mjs';
import { monitorProgressiveAjop } from './monitor-ajop-progressive.mjs';

// Isolated Anvil only. This script never accepts an RPC URL or a real wallet key.
if (!process.env.ANVIL_BIN) throw Error('Set ANVIL_BIN to the local Anvil executable.');
const source = `pragma solidity ^0.8.20;
interface T { function transferFrom(address,address,uint256) external returns(bool); }
contract MockUSDC {
  mapping(address=>uint256) public balanceOf;
  mapping(address=>mapping(address=>uint256)) public allowance;
  function decimals() external pure returns(uint8) { return 6; }
  function mint(address a,uint256 n) external { balanceOf[a]+=n; }
  function approve(address a,uint256 n) external returns(bool) { allowance[msg.sender][a]=n; return true; }
  function transfer(address a,uint256 n) external returns(bool) { balanceOf[msg.sender]-=n; balanceOf[a]+=n; return true; }
  function transferFrom(address f,address t,uint256 n) external returns(bool) {
    allowance[f][msg.sender]-=n; balanceOf[f]-=n; balanceOf[t]+=n; return true;
  }
}
contract MockRouter {
  function addLiquidity(address a,address b,uint256 x,uint256 y,uint256 minX,uint256 minY,address,uint256)
    external returns(uint256,uint256,uint256) {
    require(x>=minX && y>=minY); require(T(a).transferFrom(msg.sender,address(this),x));
    require(T(b).transferFrom(msg.sender,address(this),y)); return (x,y,1);
  }
}
contract SkewRouter {
  function addLiquidity(address a,address b,uint256 x,uint256 y,uint256,uint256,address,uint256)
    external returns(uint256,uint256,uint256) {
    uint256 usedY = y * 99 / 100;
    require(T(a).transferFrom(msg.sender,address(this),x));
    require(T(b).transferFrom(msg.sender,address(this),usedY)); return (x,usedY,1);
  }
}
`;
const compiled = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { 'Mocks.sol': { content: source } },
  settings: { evmVersion: 'cancun', outputSelection: { '*': { '*': ['abi','evm.deployedBytecode.object'] } } } })));
const errors = (compiled.errors ?? []).filter(e => e.severity === 'error');
if (errors.length) throw Error(errors.map(e => e.formattedMessage).join('\n'));
const mocks = compiled.contracts['Mocks.sol'];
const artifact = compileProgressive();
const listener = createServer();
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const child = spawn(process.env.ANVIL_BIN, ['--host','127.0.0.1','--port',String(port),'--chain-id','8453','--silent'],
  { windowsHide: true, stdio: 'ignore' });
let childError;
child.on('error', error => { childError = error; });
const url = `http://127.0.0.1:${port}`;
let id = 0;
async function rpc(method, params = []) {
  const res = await fetch(url, { method:'POST', headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}), signal:AbortSignal.timeout(10000) });
  const body = await res.json();
  if (!res.ok || body.error) throw Error(method + ': ' + (body.error?.message ?? res.status));
  return body.result;
}
async function send(from, to, data) {
  const tx = { from, data, gas:'0x1c9c380', value:'0x0', ...(to ? {to} : {}) };
  const hash = await rpc('eth_sendTransaction', [tx]);
  let receipt;
  for (let i=0; i<100 && !receipt; i++) {
    receipt = await rpc('eth_getTransactionReceipt', [hash]);
    if (!receipt) await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(receipt?.status, '0x1', 'local transaction failed');
  return receipt;
}
async function read(to, abi, functionName, args=[]) {
  const data = encodeFunctionData({abi,functionName,args});
  return decodeFunctionResult({abi,functionName,data:await rpc('eth_call',[{to,data},'latest'])});
}
async function call(from, to, abi, functionName, args=[]) {
  return send(from,to,encodeFunctionData({abi,functionName,args}));
}
try {
  let ready=false;
  for (let i=0;i<100;i++) {
    if (childError || child.exitCode !== null) throw Error('Local Anvil failed to start.');
    try { ready = (await rpc('eth_chainId')) === '0x2105'; } catch {}
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve,100));
  }
  assert.ok(ready, 'local Anvil not ready');
  assert.match(await rpc('web3_clientVersion'), /anvil/i);
  const [operator, beneficiary, team, lp] = (await rpc('eth_accounts')).map(address => getAddress(address));
  const usdc = getAddress('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913');
  const router = getAddress('0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24');
  for (const [target, name] of [[usdc,'MockUSDC'],[router,'MockRouter']]) {
    await rpc('anvil_setCode',[target,'0x'+mocks[name].evm.deployedBytecode.object]);
  }
  const ca = artifact.contracts.coordinator.abi;
  const creation = encodeDeployData({abi:ca,bytecode:'0x'+artifact.contracts.coordinator.evm.bytecode.object,args:[operator]});
  const coordinator = getAddress((await send(operator,null,creation)).contractAddress);
  const config = {operatorRecipient:beneficiary,teamBeneficiary:team,lpRecipient:lp,saleOwner:operator,
    votingSeconds:604800,executionDelaySeconds:172800,quorumBps:0};
  const launch = prepareCoordinatorLaunch(coordinator,config);
  const launchReceipt = await send(operator,coordinator,launch.data);
  const token = getAddress(await read(coordinator,ca,'token'));
  const sale = getAddress(await read(coordinator,ca,'sale'));
  const liquidity = getAddress(await read(coordinator,ca,'liquidity'));
  const proceeds = getAddress(await read(coordinator,ca,'proceeds'));
  const budget = getAddress(await read(coordinator,ca,'budget'));
  const ta=artifact.contracts.token.abi, sa=artifact.contracts.sale.abi, ua=mocks.MockUSDC.abi;
  const vault = getAddress(await read(token,ta,'teamVault'));
  assert.equal(await read(sale,sa,'paused'),true);
  assert.equal(getAddress(await read(sale,sa,'liquidityManager')),liquidity);
  await assert.rejects(read(vault,artifact.contracts.teamVault.abi,'release'));
  await assert.rejects(read(token,ta,'mintForSale',[operator,1n]));
  await call(operator,sale,sa,'unpause');
  const fullUsdc = 302_400_000_000n * 1_000_000n;
  await call(operator,usdc,ua,'mint',[operator,fullUsdc]);
  await call(operator,usdc,ua,'approve',[sale,fullUsdc]);
  const small = 100n * 1_000_000n;
  await call(operator,sale,sa,'buy',[small,10_000n*10n**18n,2n**255n]);
  assert.equal(await read(token,ta,'balanceOf',[operator]),10_000n*10n**18n);
  assert.equal(await read(token,ta,'balanceOf',[router]),2_500n*10n**18n);
  assert.equal(await read(usdc,ua,'balanceOf',[proceeds]),50n*1_000_000n);
  assert.equal(await read(usdc,ua,'balanceOf',[budget]),25n*1_000_000n);
  assert.equal(await read(usdc,ua,'balanceOf',[router]),25n*1_000_000n);
  await assert.rejects(read(sale,sa,'quote',[1n]));
  await assert.rejects(read(sale,sa,'quote',[fullUsdc]));
  await rpc('anvil_setCode',[router,'0x60006000fd']);
  const deferred = 4n * 1_000_000n;
  await call(operator,sale,sa,'buy',[deferred,400n*10n**18n,2n**255n]);
  const la=artifact.contracts.liquidity.abi;
  assert.equal(await read(liquidity,la,'pendingUsdc'),1n*1_000_000n);
  assert.equal(await read(token,ta,'balanceOf',[liquidity]),100n*10n**18n);
  // A router that spends too much AJOP for the USDC used must not consume the queue.
  await rpc('anvil_setCode',[router,'0x'+mocks.SkewRouter.evm.deployedBytecode.object]);
  await call(operator,liquidity,la,'retry');
  assert.equal(await read(liquidity,la,'pendingUsdc'),1n*1_000_000n);
  assert.equal(await read(token,ta,'balanceOf',[liquidity]),100n*10n**18n);
  await rpc('anvil_setCode',[router,'0x'+mocks.MockRouter.evm.deployedBytecode.object]);
  await call(operator,liquidity,la,'retry');
  assert.equal(await read(liquidity,la,'pendingUsdc'),0n);
  assert.equal(await read(token,ta,'balanceOf',[liquidity]),0n);
  const addresses = {coordinator, tokenDeployer:getAddress(await read(coordinator,ca,'tokenDeployer')),
    token,teamVault:vault,sale,proceeds,liquidity,budget};
  const codeHashes = {};
  for (const [role, address] of Object.entries({...addresses,usdc,router})) {
    codeHashes[role] = keccak256(await rpc('eth_getCode',[address,'latest']));
  }
  const monitorConfig = {addresses,codeHashes,launchTransactionHash:launchReceipt.transactionHash,
    roles:{operator,operatorRecipient:beneficiary,teamBeneficiary:team,lpRecipient:lp,saleOwner:operator},
    governance:{votingSeconds:604800,executionDelaySeconds:172800,quorumBps:0},
    expectPaused:false,maxFinalizedAgeSeconds:3600};
  const localMonitorFetch = async (_origin, options) => {
    const request = JSON.parse(options.body);
    if (request.method === 'eth_getBlockByNumber' && request.params[0] === 'finalized') request.params[0]='latest';
    return fetch(url,{...options,body:JSON.stringify(request)});
  };
  const monitored = await monitorProgressiveAjop(monitorConfig,['https://local-one.example','https://local-two.example'],localMonitorFetch);
  assert.deepEqual(monitored.alerts,[]);
  const ba=artifact.contracts.budget.abi;
  await call(operator,budget,ba,'propose',[beneficiary,4n*1_000_000n,keccak256('0x01')]);
  const proposal=await read(budget,ba,'proposalCount');
  await call(operator,token,ta,'approve',[budget,1600n*10n**18n]);
  await call(operator,budget,ba,'lock',[proposal,1600n*10n**18n]);
  await call(operator,budget,ba,'castVote',[proposal,true]);
  await rpc('evm_increaseTime',[9*86400+1]);
  await rpc('evm_mine');
  await call(operator,budget,ba,'execute',[proposal]);
  assert.equal(await read(sale,sa,'totalDaoUsdcReceived'),4n*1_000_000n);
  assert.equal(await read(usdc,ua,'balanceOf',[proceeds]),56n*1_000_000n);
  assert.equal(await read(usdc,ua,'balanceOf',[budget]),22n*1_000_000n);
  const localNow=()=>Date.now()+9*86400*1000;
  assert.deepEqual((await monitorProgressiveAjop(monitorConfig,['https://local-one.example','https://local-two.example'],localMonitorFetch,localNow)).alerts,[]);
  await call(operator,sale,sa,'buy',[fullUsdc-small-deferred-3_200_000n,0n,2n**255n]);
  assert.equal(await read(token,ta,'totalSupply'),42_000_000_000_000n*10n**18n);
  assert.equal(await read(token,ta,'remainingForSale'),0n);
  await assert.rejects(read(sale,sa,'quote',[4n]));
  const va=artifact.contracts.teamVault.abi;
  await call(operator,vault,va,'release');
  assert.equal(await read(token,ta,'balanceOf',[team]),2_100_000_000_000n*10n**18n);
  assert.deepEqual((await monitorProgressiveAjop(monitorConfig,['https://local-one.example','https://local-two.example'],localMonitorFetch,localNow)).alerts,[]);
  console.log(JSON.stringify({scope:'isolated-local-anvil-only',checks:['paused launch','100 USDC purchase and both LP assets',
    '50/25/25 allocation','router failure queues both assets and retry clears queue',
    'DAO purchase sends 100% to treasury','monitor reconciles buyer, DAO and LP issuance','full cap and excess rejected','team release at full distribution'],operatorSignatureRequested:false,mainnetBroadcast:false}));
} finally {
  child.kill();
}
