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

const sugar={name:'White sugar',unit:'1 kg',category:'Pantry',price:52.50,stock:7};

test('adds a stocked product, then edits it without repricing a pending order',async t=>{
 const f=await fixture(t);
 const p=await f.call('product',sugar,201);
 assert.equal(p.name,'White sugar');assert.equal(p.unit,'1 kg');assert.equal(await f.stock(p.id),7);
 const old=await f.request([{id:p.id,qty:2,price:52.5}]);
 assert.equal(old.estimate,105);
 await f.call('product',{id:p.id,name:'Fine white sugar',unit:'900 g',category:'Bakery',price:60.25});
 assert.equal(await f.stock(p.id),7);
 const ready=await f.call('review',{id:old.id,quantities:[2]});
 assert.equal(ready.total,105);assert.deepEqual(ready.confirmed[0],{...old.items[0],qty:2});
 const fresh=await f.request([{id:p.id,qty:1,price:60.25}]);
 assert.equal(fresh.estimate,60.25); assert.equal(fresh.items[0].name,'Fine white sugar');
 assert.equal(fresh.items[0].unit,'900 g');
});

test('hidden products cannot be ordered but existing requests can still be filled',async t=>{
 const f=await fixture(t);
 const p=await f.call('product',sugar,201),old=await f.request([{id:p.id,qty:1}]);
 const hidden=await f.call('visibility',{id:p.id,hidden:true});assert.equal(hidden.hidden,true);
 await f.call('request',{name:'Demo Buyer',items:[{id:p.id,qty:1}]},409);
 const ready=await f.call('review',{id:old.id,quantities:[1]}); assert.equal(ready.status,'Ready for pickup');
 const reopened=await fixture(t,f.db);
 const saved=(await (await reopened.get('/api/state')).json()).products.find(x=>x.id===p.id);
 assert.equal(saved.hidden,true);assert.equal(saved.stock,6);
 await f.call('visibility',{id:p.id,hidden:false});
 assert.equal((await f.request([{id:p.id,qty:1}])).estimate,52.5);
});

test('rejects invalid product details and basket prices that changed',async t=>{
 const f=await fixture(t);
 await f.call('product',{...sugar,price:2.345},400);
 await f.call('product',{...sugar,name:'  '},400);
 await f.call('product',{...sugar,category:'Other'},400);
 await f.call('product',{...sugar,stock:-1},400);
 await f.call('product',{...sugar,id:'unknown'},404);
 const p=await f.call('product',sugar,201);
 await f.call('visibility',{id:p.id,hidden:'yes'},400);
 const r=await f.call('request',{name:'Demo Buyer',items:[{id:p.id,qty:1,price:50}]},409);
 assert.match(r.error,/new price/);
});
