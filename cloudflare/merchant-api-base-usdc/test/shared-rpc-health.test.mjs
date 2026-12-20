import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {sharedRpcHealth} from "../src/lib/shared-rpc-health.js";

function setup() {
  const sqlite=new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../drizzle/0016_shared_rpc_health.sql",import.meta.url),"utf8"));
  const db={prepare(sql) {
    let args=[];
    const statement={bind(...values){args=values;return statement;},
      first(){return sqlite.prepare(sql).get(...args)??null;},
      run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}};
    return statement;
  }};
  return {db,close:()=>sqlite.close()};
}
const key="a".repeat(64), healthy={healthy:true,failures:{}};
test("shared probes coalesce concurrent isolates and expire healthy results",async()=>{
  const t=setup();let time=1000,calls=0,release;
  const options={now:()=>time,uuid:()=>String(++calls),sleep:async()=>{}};
  const first=sharedRpcHealth(t.db,key,()=>new Promise(resolve=>{release=()=>resolve(healthy)}),options);
  await new Promise(resolve=>setImmediate(resolve));
  const concurrent=await sharedRpcHealth(t.db,key,()=>{throw Error("duplicate")},options);
  assert.equal(concurrent.healthy,false);
  assert.equal(concurrent.failures.cache,"probe_in_progress");
  release();assert.deepEqual(await first,healthy);
  assert.deepEqual(await sharedRpcHealth(t.db,key,()=>{throw Error("cached")},options),healthy);
  time+=60001;
  assert.deepEqual(await sharedRpcHealth(t.db,key,async()=>healthy,options),healthy);
  t.close();
});

test("contending requests use only a fresh completed probe result",async()=>{
  const t=setup();let time=1000,release,waits=0,serial=0;
  const options={now:()=>time,uuid:()=>String(++serial),sleep:async()=>{
    waits++;release();await first;
  }};
  const first=sharedRpcHealth(t.db,key,()=>new Promise(resolve=>{release=()=>resolve(healthy)}),options);
  await new Promise(resolve=>setImmediate(resolve));
  const second=await sharedRpcHealth(t.db,key,()=>{throw Error("duplicate")},options);
  assert.deepEqual(second,healthy);assert.equal(waits,1);assert.deepEqual(await first,healthy);
  t.close();
});
test("rate limits back off and expired or unavailable cache fails closed",async()=>{
  const t=setup();let time=1000,probes=0;
  const options={now:()=>time,uuid:()=>"lease"};
  const limited={healthy:false,failures:{chain:"http_429"}};
  const probe=async()=>{probes++;return limited};
  assert.deepEqual(await sharedRpcHealth(t.db,key,probe,options),limited);
  time+=119999;
  assert.deepEqual(await sharedRpcHealth(t.db,key,probe,options),limited);
  assert.equal(probes,1);
  time+=2;
  assert.deepEqual(await sharedRpcHealth(t.db,key,probe,options),limited);
  assert.equal(probes,2);
  t.close();
  assert.equal((await sharedRpcHealth(t.db,key,probe,options)).healthy,false);
  assert.equal((await sharedRpcHealth(null,key,probe,options)).healthy,false);
});
test("a superseded lease cannot overwrite a newer probe",async()=>{
  const t=setup();let time=1000,release,serial=0;
  const options={now:()=>time,uuid:()=>String(++serial)};
  const first=sharedRpcHealth(t.db,key,()=>new Promise(resolve=>{release=()=>resolve(healthy)}),options);
  await new Promise(resolve=>setImmediate(resolve));
  time+=30001;
  const newer={healthy:false,failures:{chain:"http_429"}};
  assert.deepEqual(await sharedRpcHealth(t.db,key,async()=>newer,options),newer);
  release();assert.equal((await first).healthy,false);
  assert.deepEqual(await sharedRpcHealth(t.db,key,async()=>healthy,options),newer);
  t.close();
});

test("a provider's longer retry-after extends the shared backoff",async()=>{
  const t=setup();let time=1000,probes=0;
  const options={now:()=>time,uuid:()=>"lease"};
  const limited={healthy:false,failures:{chain:"http_429"},retryAfterMs:600000};
  const probe=async()=>{probes++;return limited};
  await sharedRpcHealth(t.db,key,probe,options);
  time+=599999;
  assert.deepEqual(await sharedRpcHealth(t.db,key,probe,options),limited);
  assert.equal(probes,1);
  time+=2;
  assert.deepEqual(await sharedRpcHealth(t.db,key,probe,options),limited);
  assert.equal(probes,2);
  t.close();
});
