import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeServer } from './server.js';
async function fixture(t,file){
 const dir=file?null:await mkdtemp(join(tmpdir(),'market-day-test-'));
 if(dir)t.after(()=>rm(dir,{recursive:true,force:true}));
 const db=file||join(dir,'demo.json'),server=makeServer({file:db});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r));});
 const base='http://127.0.0.1:'+server.address().port;
 const get=path=>fetch(base+path);
 const post=(path,data)=>fetch(base+'/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 const call=async(path,data,status=200)=>{const r=await post(path,data);assert.equal(r.status,status);return r.json();};
 const request=(items,name='Demo Buyer')=>call('request',{name,items},201);
 const stock=async id=>(await (await get('/api/state')).json()).products.find(p=>p.id===id).stock;
 return {db,get,post,call,request,stock};
}
test('serves the storefront, styling and the JavaScript module',async t=>{
 const f=await fixture(t),r=await f.get('/');
 assert.equal(r.status,200);assert.match(await r.text(),/Market Day/);
 assert.match((await f.get('/app.js')).headers.get('content-type'),/text\/javascript/);
 assert.equal((await f.get('/style.css')).status,200);
});
test('shop confirms an unchanged request and records pickup payment once',async t=>{
 const f=await fixture(t),o=await f.request([{id:'rice',qty:2}]);
 assert.equal(o.estimate,156);
 assert.equal((await f.call('pickup',{id:o.id},409)).error,'This order is not ready for pickup.');
 const ready=await f.call('review',{id:o.id,quantities:[2]});
 assert.equal(ready.status,'Ready for pickup');assert.equal(ready.total,156);assert.equal(await f.stock('rice'),12);
 const collected=await f.call('pickup',{id:o.id});assert.equal(collected.status,'Collected');assert.equal(collected.paidAtPickup,true);
 await f.call('pickup',{id:o.id},409);assert.equal(await f.stock('rice'),12);
});
test('buyer accepts a revised total after an item sells out',async t=>{
 const f=await fixture(t),o=await f.request([{id:'bread',qty:1},{id:'milk',qty:2}]);
 await f.call('stock',{id:'bread',qty:0});
 await f.call('review',{id:o.id,quantities:[1,2]},409);
 const updated=await f.call('review',{id:o.id,quantities:[0,2]});
 assert.equal(updated.status,'Review changes');assert.equal(updated.total,60);
 await f.call('pickup',{id:o.id},409);
 assert.equal((await f.call('accept',{id:o.id})).status,'Ready for pickup');
 assert.equal(await f.stock('milk'),10);
 const reopened=await fixture(t,f.db);
 const records=await (await reopened.get('/api/state')).json();
 assert.equal(records.orders[0].status,'Ready for pickup');assert.equal(await reopened.stock('milk'),10);
});
test('declining a revised order restores reserved stock',async t=>{
 const f=await fixture(t),o=await f.request([{id:'eggs',qty:3}]);
 await f.call('review',{id:o.id,quantities:[2]});assert.equal(await f.stock('eggs'),3);
 assert.equal((await f.call('decline',{id:o.id})).status,'Declined');
 assert.equal(await f.stock('eggs'),5);await f.call('decline',{id:o.id},409);
});
test('rejects unavailable stock, invalid quantities and duplicate lines',async t=>{
 const f=await fixture(t);
 await f.call('request',{name:'Demo',items:[{id:'curd',qty:1}]},409);
 await f.call('request',{name:'Demo',items:[{id:'rice',qty:-1}]},400);
 await f.call('request',{name:'Demo',items:[{id:'rice',qty:1},{id:'rice',qty:1}]},400);
 await f.call('stock',{id:'rice',qty:3.5},400);
});
test('shop can mark a request entirely unavailable without charging',async t=>{
 const f=await fixture(t),o=await f.request([{id:'carrot',qty:2}]);
 const rejected=await f.call('review',{id:o.id,quantities:[0]});
 assert.equal(rejected.status,'Unavailable');assert.equal(rejected.total,0);assert.equal(await f.stock('carrot'),8);
});
