import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reconcileReceipt } from './reconcile-direct-sales.mjs';

const record = JSON.parse(await readFile(new URL('../../docs/launch/ajop-direct-base-deployment-20261222.json', import.meta.url)));
const a = Object.fromEntries(Object.entries(record.launch.addresses).map(([k,v]) => [k,v.toLowerCase()]));
const team = record.roles.teamRecipient.toLowerCase();
const buyer = '0x' + '1'.repeat(40), zero = '0x' + '0'.repeat(40);
const usdc = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const transfer = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const purchase = '0xf761777482b4b40d2bcc0d050cfba6829900a2d8b3484bd0244ec0feeb3db504';
const allocation = '0x2902c2711f8735422c153661cd3f7a8cdd5a98261530cef283a1b84bbb3718f1';
const topic = address => '0x' + address.slice(2).padStart(64,'0');
const data = (...values) => '0x' + values.map(v => BigInt(v).toString(16).padStart(64,'0')).join('');
const log = (address, topics, ...values) => ({address, topics, data:data(...values)});
const move = (asset, from, to, amount) => log(asset, [transfer, topic(from), topic(to)], amount);
function receipt() {
  return {status:'0x1', transactionHash:'0x'+'2'.repeat(64), blockHash:'0x'+'3'.repeat(64), blockNumber:'0x4645eef',
    logs:[move(usdc,buyer,a.proceeds,1000000), move(usdc,a.proceeds,team,250000),
      move(usdc,a.proceeds,a.budget,250000), log(a.proceeds,[allocation],1000000,500000,250000,250000),
      move(a.token,zero,buyer,100n*10n**18n), log(a.sale,[purchase,topic(buyer)],1000000,100n*10n**18n)]};
}

test('reconciles actual purchase, allocation and all token transfers', () => {
  const result = reconcileReceipt(receipt());
  assert.equal(result.grossUsdcAtomic,'1000000');
  assert.equal(result.lockedUsdcAtomic,'500000');
  assert.equal(result.teamUsdcAtomic,'250000');
  assert.equal(result.budgetUsdcAtomic,'250000');
  assert.equal(result.externalPayment,'unverified');
});

test('rejects missing, duplicate, reverted and inconsistent receipts', () => {
  for (const mutate of [r => r.status='0x0', r => r.logs.pop(), r => r.logs.splice(1,1),
    r => r.logs.push(r.logs[0]), r => r.logs[3].data=data(1000000,400000,350000,250000),
    r => r.logs[4].data=data(1)]) {
    const r = receipt(); mutate(r); assert.throws(() => reconcileReceipt(r));
  }
});
