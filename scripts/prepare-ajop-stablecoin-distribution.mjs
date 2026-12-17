import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import solc from 'solc';
import {encodeDeployData,getAddress,isAddress,keccak256} from 'viem';

const sourcePath='src/production/AjopStablecoinDistribution.sol';
const zero='0x'+'0'.repeat(40);
export function validateConfig(input) {
  if (!input || typeof input!=='object' || Array.isArray(input)) throw Error('Configuration object required');
  const keys=['chainId','operator','treasury','owner','unsoldRecipient','usdc','usdt','usdcDecimals','usdtDecimals','startsAt','endsAt'];
  if (Object.keys(input).some(k=>!keys.includes(k)) || keys.some(k=>input[k]===undefined)) throw Error('Unexpected or missing configuration fields');
  const out={};
  for (const key of ['operator','treasury','owner','unsoldRecipient','usdc','usdt']) {
    if (typeof input[key]!=='string' || !isAddress(input[key]) || input[key].toLowerCase()===zero) throw Error('Invalid '+key);
    out[key]=getAddress(input[key]);
  }
  if (out.usdc===out.usdt) throw Error('Payment assets must be distinct');
  if (['operator','treasury','owner','unsoldRecipient'].some(k=>out[k]===out.usdc || out[k]===out.usdt)) throw Error('Roles cannot be payment token contracts');
  for (const key of ['usdcDecimals','usdtDecimals']) {
    if (!Number.isInteger(input[key]) || input[key]<0 || input[key]>18) throw Error('Invalid '+key);
    out[key]=input[key];
  }
  for (const key of ['chainId','startsAt','endsAt']) {
    if (!['string','number'].includes(typeof input[key]) || !/^[1-9][0-9]*$/.test(String(input[key])) ||
        (typeof input[key]==='number' && !Number.isSafeInteger(input[key]))) throw Error('Invalid '+key);
    out[key]=BigInt(input[key]);
  }
  if (out.chainId>=2n**256n || out.startsAt>=out.endsAt || out.endsAt>=2n**64n) throw Error('Invalid chain or sale window');
  return out;
}

export function buildPackage(input) {
  const config=validateConfig(input);
  const source=readFileSync(sourcePath,'utf8');
  const compiled=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{'Distribution.sol':{content:source}},
    settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}}),{
      import:name=>{try{return {contents:readFileSync(path.join(process.cwd(),'node_modules',name),'utf8')}}catch{return {error:'Import not found: '+name}}}
    }));
  const errors=(compiled.errors||[]).filter(e=>e.severity==='error');
  if (errors.length) throw Error(errors.map(e=>e.formattedMessage).join('\n'));
  const artifact=compiled.contracts['Distribution.sol'].AjopStablecoinDistribution;
  const data=encodeDeployData({abi:artifact.abi,bytecode:'0x'+artifact.evm.bytecode.object,args:[config]});
  const publicConfig=Object.fromEntries(Object.entries(config).map(([k,v])=>[k,typeof v==='bigint'?v.toString():v]));
  const manifest={status:'unsigned-review-only',chainId:config.chainId.toString(),config:publicConfig,
    compiler:solc.version(),evmVersion:'shanghai',optimizerRuns:200,
    sourceSha256:createHash('sha256').update(source).digest('hex'),creationDataKeccak256:keccak256(data),
    maxSupply:(42_000_000_000_000n*10n**18n).toString(),operatorBps:500,saleBps:9500,ajopPerStablecoin:'100',
    note:'No nonce, gas, signature, broadcast, or authorization is included.'};
  return {manifest,transaction:{chainId:config.chainId.toString(),data,value:'0x0'}};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [configPath,output,...extra]=process.argv.slice(2);
    if (!configPath || !output || extra.length) throw Error('Usage: node scripts/prepare-ajop-stablecoin-distribution.mjs CONFIG.json NEW_OUTPUT_DIRECTORY');
    const input=JSON.parse(await readFile(configPath,'utf8'));
    const result=buildPackage(input);
    await mkdir(output); // Refuse to overwrite an existing review package.
    for (const [name,value] of Object.entries(result)) await writeFile(path.join(output,name+'.json'),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
    console.log('Unsigned review package created. No transaction was sent.');
  } catch (error) {console.error(error.message);process.exitCode=1;}
}
