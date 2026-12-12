import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeServer } from './server.js';
import { createAuth } from './auth.js';
const password='fictional-test-passphrase';
async function fixture(t,file){
 const dir=file?null:await mkdtemp(join(tmpdir(),'market-day-test-'));
 if(dir)t.after(()=>rm(dir,{recursive:true,force:true}));
 const db=file||join(dir,'demo.json'),server=makeServer({file:db});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r));});
 const base='http://127.0.0.1:'+server.address().port;
 const auth=createAuth({file:db+'.users.json'});
 if(!file)for(const role of ['admin','employee','customer'])await auth.register({username:'test-'+role,password,role});
 const roles={};
 const get=(path,role='admin')=>fetch(base+path,{headers:roles[role]?{cookie:roles[role]}:{}});
 const raw=(path,data,cookie)=>fetch(base+'/api/'+path,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const login=async(username,role)=>{
  const r=await raw('login',{username,password,role});assert.equal(r.status,200);
  return r.headers.get('set-cookie').split(';')[0];
 };
 for(const role of ['admin','employee','customer'])roles[role]=await login('test-'+role,role);
 const post=(path,data,role=['request','accept','decline'].includes(path)?'customer':'admin')=>raw(path,data,roles[role]);
 const call=async(path,data,status=200)=>{const r=await post(path,data);assert.equal(r.status,status);return r.json();};
 const request=(items,name='Demo Buyer')=>call('request',{name,items},201);
 const stock=async id=>(await (await get('/api/state')).json()).products.find(p=>p.id===id).stock;
 return {db,get,post,call,request,stock,raw,login};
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

test('category and employee actions enforce roles and customers see only their own orders',async t=>{
 const f=await fixture(t);
 const guest=await f.raw('category',{action:'create',name:'Beverages'});
 assert.equal(guest.status,401);
 assert.equal((await f.post('category',{action:'create',name:'Beverages'},'employee')).status,403);
 assert.equal((await f.post('stock',{id:'rice',qty:1},'customer')).status,403);
 assert.equal((await f.post('product',sugar,'employee')).status,403);
 assert.equal((await f.raw('login',{username:'test-admin',password,role:'employee'})).status,401);
 const c=await f.call('category',{action:'create',name:'Beverages'});
 const withField=await f.call('category',{action:'add-field',id:c.id,label:'Brand',type:'text'});
 const field=withField.fields[0];
 const tea=await f.call('product',{name:'Black tea',category:'Beverages',unit:'250 g',price:99,stock:10,attributes:{[field.id]:'Demo Tea'}},201);
 const response=await f.raw('signup',{username:'other-buyer',password,role:'admin'});
 assert.equal(response.status,201);
 assert.equal((await f.raw('login',{username:'other-buyer',password,role:'admin'})).status,401);
 const other=await f.login('other-buyer','customer');
 const first=await f.request([{id:tea.id,qty:2},{id:'rice',qty:1}]);
 assert.equal((await f.post('review',{id:first.id,quantities:[3,1]},'employee')).status,400);
 assert.equal((await f.raw('accept',{id:first.id},other)).status,404);
 const mine=await (await f.get('/api/state','customer')).json();
 const publicState=await (await f.get('/api/state','guest')).json();
 assert.equal(mine.orders[0].id,first.id);assert.deepEqual(publicState.orders,[]);
 assert.equal(publicState.products.find(p=>p.id===tea.id).attributes[field.id],'Demo Tea');
 const ready=await f.post('review',{id:first.id,quantities:[2,1]},'employee');
 assert.equal((await ready.json()).status,'Ready for pickup');
});

test('a 13-line basket is no longer tied to the original seed size',async t=>{
 const f=await fixture(t);
 await f.call('stock',{id:'curd',qty:1});
 await f.call('product',sugar,201);
 const s=await (await f.get('/api/state','customer')).json();
 const req=await f.request(s.products.map(p=>({id:p.id,qty:1,price:p.price})));
 assert.equal(req.items.length,13);
 assert.equal(req.estimate,s.products.reduce((n,p)=>n+p.price,0));
});

test('admins can set category icons and manage category and product photos',async t=>{
 const f=await fixture(t);
 const data='UklGRjQAAABXRUJQVlA4ICgAAABwAQCdASoQABAAAUAmJaACdAF1AAD+8FMdhhME6/+Ur/43f7st4AAA';
 const c=await f.call('category',{action:'create',name:'Beverages'});
 const updated=await f.call('category',{action:'set-icon',id:c.id,icon:'☕'});
 assert.equal(updated.icon,'☕');
 await f.call('category',{action:'set-icon',id:c.id,icon:'not-an-icon'},400);
 const request={kind:'category',ownerId:c.id,data};
 assert.equal((await f.post('image',request,'employee')).status,403);
 assert.equal((await f.raw('image',request)).status,401);
 await f.call('image',{...request,data:'aW52YWxpZA=='},400);
 const first=(await f.call('image',request,201)).photo;
 const getImage=(id,role='guest')=>f.get('/api/image/'+id,role);
 const img=await getImage(first.id);
 assert.equal(img.status,200);
 assert.equal(img.headers.get('content-type'),'image/webp');
 assert.deepEqual(Buffer.from(await img.arrayBuffer()),Buffer.from(data,'base64'));
 const second=(await f.call('image',request,201)).photo;
 assert.notEqual(first.id,second.id);
 assert.equal((await getImage(first.id)).status,404);
 await f.call('category',{action:'remove',id:c.id});
 assert.equal((await getImage(second.id)).status,404);

 const p=(await f.call('image',{kind:'product',ownerId:'rice',data},201)).photo;
 await f.call('visibility',{id:'rice',hidden:true});
 assert.equal((await getImage(p.id)).status,404);
 assert.equal((await getImage(p.id,'admin')).status,200);
 await f.call('image',{kind:'product',ownerId:'rice',remove:true});
 assert.equal((await getImage(p.id,'admin')).status,404);
});

test('employee cancellation releases revised stock exactly once through a restart',async t=>{
 const f=await fixture(t),o=await f.request([{id:'milk',qty:3}]);const b={id:o.id,reason:'Not collected'};
 assert.equal(await f.stock('milk'),12);
 await f.call('review',{id:o.id,quantities:[2]});
 assert.equal(await f.stock('milk'),10);
 assert.equal((await f.raw('cancel',b)).status,401);
 assert.equal((await f.post('cancel',b,'customer')).status,403);
 assert.equal((await f.post('cancel',{id:o.id,reason:'invalid'},'employee')).status,400);
 assert.equal(await f.stock('milk'),10);
 const attempts=await Promise.all([f.post('cancel',b,'employee'),f.post('cancel',b,'employee')]);
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
 const cancelled=await attempts.find(r=>r.status===200).json();
 assert.equal(cancelled.status,'Cancelled');
 assert.equal(cancelled.cancellation.staffName,'test-employee');assert.equal(cancelled.cancellation.reason,'Not collected');
 assert.equal(await f.stock('milk'),12);
 await f.call('accept',{id:o.id},409);await f.call('decline',{id:o.id},409);await f.call('pickup',{id:o.id},409);
 const reopened=await fixture(t,f.db);
 await reopened.call('cancel',b,409);
 assert.equal(await reopened.stock('milk'),12);
 const [customer]=((await (await reopened.get('/api/state','customer')).json()).orders);
 assert.equal(customer.status,'Cancelled');assert.equal(customer.cancellation,undefined);
});

test('cancel open requests without restocking, and ready orders without undoing stock edits',async t=>{
 const f=await fixture(t);
 const requested=await f.request([{id:'milk',qty:3}]);
 assert.equal((await f.call('cancel',{id:requested.id,reason:'Buyer requested'})).status,'Cancelled');
 assert.equal(await f.stock('milk'),12);
 const ready=await f.request([{id:'milk',qty:3}]);
 await f.call('review',{id:ready.id,quantities:[2]});
 await f.call('accept',{id:ready.id});
 await f.call('stock',{id:'milk',qty:4});
 await f.call('cancel',{id:ready.id,reason:'Not collected'});
 assert.equal(await f.stock('milk'),6);
});

test('collected, declined and unavailable orders are final',async t=>{
 const f=await fixture(t);
 for(const [qty,next,stock] of [[3,'pickup',9],[2,'decline',9],[0,null,9]]){
  const o=await f.request([{id:'milk',qty:3}]);
  await f.call('review',{id:o.id,quantities:[qty]});
  if(next)await f.call(next,{id:o.id});
  await f.call('cancel',{id:o.id,reason:'Other'},409);
  assert.equal(await f.stock('milk'),stock);
 }
});
