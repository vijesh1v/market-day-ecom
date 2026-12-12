import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuth } from './auth.js';
import { createImageStore, MAX_IMAGE_REQUEST } from './images.js';
import { hydrateCatalog, categoryAction, productCatalogDetails } from './catalog.js';
const seed = [
 ['banana','Nendran bananas','Produce','500 g',48,10,'🍌'],
 ['tomato','Tomatoes','Produce','500 g',28,12,'🍅'],
 ['carrot','Carrots','Produce','500 g',44,8,'🥕'],
 ['onion','Red onions','Produce','1 kg',54,15,'🧅'],
 ['milk','Whole milk','Dairy & eggs','500 ml',30,12,'🥛'],
 ['eggs','Farm eggs','Dairy & eggs','6 pieces',48,5,'🥚'],
 ['curd','Fresh curd','Dairy & eggs','400 g',42,0,'🥣'],
 ['rice','Kerala matta rice','Pantry','1 kg',78,14,'🍚'],
 ['dal','Toor dal','Pantry','500 g',92,9,'🫘'],
 ['coconut','Coconut oil','Pantry','500 ml',165,6,'🥥'],
 ['bread','Whole wheat bread','Bakery','400 g',49,8,'🍞'],
 ['bun','Tea buns','Bakery','4 pieces',40,4,'🥯']
].map(([id,name,category,unit,price,stock,icon])=>({id,name,category,unit,price,stock,icon}));
const MAX_BASKET_LINES=100;
const cancellationReasons=new Set(['Buyer requested','Not collected','Shop unable to fulfil','Other']);
const moneyTotal=items=>items.reduce((sum,item)=>sum+Math.round(item.price*100)*item.qty,0)/100;
const asText=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():'';
const files = new Map([['/',['index.html','text/html']],['/style.css',['style.css','text/css']],['/app.js',['app.js','text/javascript']],['/category-ui.js',['category-ui.js','text/javascript']],['/category-icons.js',['category-icons.js','text/javascript']],['/photo-ui.js',['photo-ui.js','text/javascript']]]);
function fail(status,message){throw Object.assign(new Error(message),{status});}
async function body(req,limit=12000){
 let chunks=[],size=0; for await(const c of req){size+=c.length;if(size>limit)fail(413,'Request too large.');chunks.push(c);}
 let data;try{data=JSON.parse(Buffer.concat(chunks));}catch{fail(400,'Invalid request.');}
 if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'Invalid request.');
 return data;
}
export function makeServer({file=resolve('data/demo.json')}={}){
 let state;
 try{state=JSON.parse(readFileSync(file,'utf8'));}catch(err){if(err.code!=='ENOENT')throw err;state={products:structuredClone(seed),orders:[]};}
 hydrateCatalog(state);
 const images=createImageStore(file+'.images');
 const discard=id=>{if(id)try{images.remove(id);}catch(e){console.error('Could not clean up an old catalog photo:',e.code??e.message);}};
 const auth=createAuth({file:file+'.users.json'});
 const save=next=>{mkdirSync(dirname(file),{recursive:true});writeFileSync(file+'.tmp',JSON.stringify(next,null,2));renameSync(file+'.tmp',file);state=next;};
 return createServer(async(req,res)=>{
  const route=req.url?.split('?')[0], method=req.method;
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');
  const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
  try{
   if(method==='GET'&&files.has(route)){
    const [path,type]=files.get(route),content=readFileSync(new URL('./public/'+path,import.meta.url));
    res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});return res.end(content);
   }
   const actor=auth.current(req);
   const staff=actor?.role==='admin'||actor?.role==='employee';
   if(method==='GET'&&route?.startsWith('/api/image/')){
    const id=route.slice('/api/image/'.length);
    const allowed=state.categories.some(c=>c.photo?.id===id)||state.products.some(p=>p.photo?.id===id&&(staff||!p.hidden));
    const photo=allowed?images.read(id):null;
    if(!photo)fail(404,'Image not found.');
    res.writeHead(200,{'Content-Type':photo.mime,'Content-Length':photo.bytes.length,'Content-Security-Policy':"default-src 'none'"});return res.end(photo.bytes);
   }
   if(method==='GET'&&route==='/api/state')return json({
    actor,
    categories:state.categories,
    products:staff?state.products:state.products.filter(p=>!p.hidden),
    orders:staff?state.orders:actor?state.orders.filter(o=>o.customerId===actor.id).map(({cancellation,...o})=>o):[]
   });
   if(method!=='POST'||!['/api/request','/api/stock','/api/review','/api/accept','/api/pickup','/api/decline','/api/cancel','/api/product','/api/visibility','/api/category','/api/signup','/api/login','/api/logout','/api/image'].includes(route))fail(404,'Not found.');
   if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415,'Send JSON.');
   if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)fail(403,'Open the local demo directly.');
   if(route==='/api/image'&&actor?.role!=='admin')fail(actor?403:401,'Only an admin can manage catalog photos.');
   const b=await body(req,route==='/api/image'?MAX_IMAGE_REQUEST:12000);
   if(route==='/api/signup'){
    await auth.register({username:b.username,password:b.password,role:'customer'});
    return json({created:true},201);
   }
   if(route==='/api/login'){
    const result=await auth.login({username:b.username,password:b.password,role:b.role},req);
    res.setHeader('Set-Cookie',result.cookie);return json(result.user);
   }
   if(route==='/api/logout'){res.setHeader('Set-Cookie',auth.logout(req));return json({loggedOut:true});}
   if(!actor)fail(401,'Sign in to continue.');
   const adminRoutes=['/api/product','/api/visibility','/api/category','/api/image'];
   const customerRoutes=['/api/request','/api/accept','/api/decline'];
   if(adminRoutes.includes(route)?actor.role!=='admin':customerRoutes.includes(route)?actor.role!=='customer':!staff)fail(403,'This action is not available for your role.');
   const next=structuredClone(state);
   if(route==='/api/category'){
    const previous=next.categories.find(c=>c.id===b.id)?.photo?.id;
    const result=categoryAction(next,b);save(next);
    if(b.action==='remove')discard(previous);
    return json(result);
   }
   if(route==='/api/image'){
    const entries=b.kind==='category'?next.categories:b.kind==='product'?next.products:null;
    if(!entries)fail(400,'Select a product or category.');
    const target=entries.find(entry=>entry.id===b.ownerId);
    if(!target)fail(404,'Catalog entry not found.');
    const previous=target.photo?.id;
    if(b.remove===true){delete target.photo;save(next);discard(previous);return json({photo:null});}
    const photo=images.write(b.data);
    target.photo=photo;
    try{save(next);}catch(e){discard(photo.id);throw e;}
    discard(previous);return json({photo},201);
   }
   const product=id=>next.products.find(p=>p.id===id);
   if(route==='/api/product'){
    const name=asText(b.name,70),unit=asText(b.unit,30);
    if(!name||!unit)fail(400,'Enter a product name and pack size.');
    if(typeof b.price!=='number'||!Number.isFinite(b.price)||b.price<0.01||b.price>100000||
       Math.abs(b.price*100-Math.round(b.price*100))>0.000001)fail(400,'Enter a price from ₹0.01 to ₹1,00,000, with at most two decimals.');
    if(b.id!==undefined&&!product(b.id))fail(404,'Product not found.');
    const existing=b.id!==undefined?product(b.id):null;
    const catalogDetails=productCatalogDetails(next,b,existing);
    const details={name,unit,price:Math.round(b.price*100)/100,...catalogDetails};
    if(existing){
     Object.assign(existing,details);save(next);return json(existing);
    }
    if(!Number.isInteger(b.stock)||b.stock<0||b.stock>999)fail(400,'Enter initial stock from 0 to 999.');
    const added={...details,id:randomUUID(),stock:b.stock};
    next.products.push(added);save(next);return json(added,201);
   }
   if(route==='/api/visibility'){
    const p=product(b.id);if(!p)fail(404,'Product not found.');
    if(typeof b.hidden!=='boolean')fail(400,'Select whether the product is hidden.');
    p.hidden=b.hidden;save(next);return json(p);
   }
   if(route==='/api/request'){
    const name=actor.username;
    if(!Array.isArray(b.items)||!b.items.length)fail(400,'Add items to your basket.');
    if(b.items.length>MAX_BASKET_LINES)fail(400,'A pickup request can contain up to '+MAX_BASKET_LINES+' different items.');
    const seen=new Set();
    const items=b.items.map(row=>{
     const p=product(row?.id);
     if(!p||seen.has(p.id)||!Number.isInteger(row.qty)||row.qty<1||row.qty>99)fail(400,'Invalid basket quantity.');
     seen.add(p.id);
     if(p.hidden)fail(409,p.name+' is no longer listed. Remove it from your basket to continue.');
     if(row.price!==undefined&&row.price!==p.price)fail(409,p.name+' has a new price. Review your updated basket and try again.');
     if(row.qty>p.stock)fail(409,p.name+' stock changed. Update your basket and try again.');
     return {id:p.id,name:p.name,unit:p.unit,price:p.price,qty:row.qty};
    });
    const order={id:randomUUID(),number:'MD-'+String(next.orders.length+1).padStart(3,'0'),name,customerId:actor.id,items,estimate:moneyTotal(items),status:'Requested',created:new Date().toISOString()};
    next.orders.unshift(order);save(next);return json(order,201);
   }
   if(route==='/api/stock'){
    const p=product(b.id);if(!p||!Number.isInteger(b.qty)||b.qty<0||b.qty>999)fail(400,'Enter an available quantity from 0 to 999.');
    p.stock=b.qty; save(next);return json(p);
   }
   const o=next.orders.find(x=>x.id===b.id&&(staff||x.customerId===actor.id));if(!o)fail(404,'Request not found.');
   const releaseReservedStock=()=>{
    for(const item of o.confirmed)product(item.id).stock+=item.qty;
   };
   if(route==='/api/review'){
    if(o.status!=='Requested')fail(409,'This request has already been reviewed.');
    if(!Array.isArray(b.quantities)||b.quantities.length!==o.items.length)fail(400,'Enter quantities for each item.');
    o.confirmed=o.items.map((p,i)=>{
     const qty=b.quantities[i];if(!Number.isInteger(qty)||qty<0||qty>p.qty)fail(400,'Confirmed quantities must be between zero and the requested quantity.');
     if(qty>product(p.id).stock)fail(409,p.name+' does not have enough stock.');
     return {...p,qty};
    });
    o.total=moneyTotal(o.confirmed);
    if(o.total===0){o.status='Unavailable';}
    else{
     for(const item of o.confirmed)product(item.id).stock-=item.qty;
     o.status=o.confirmed.some((p,i)=>p.qty!==o.items[i].qty)?'Review changes':'Ready for pickup';
    }
   }else if(route==='/api/accept'){
    if(o.status!=='Review changes')fail(409,'No changes are waiting for approval.');
    o.status='Ready for pickup';
   }else if(route==='/api/decline'){
    if(o.status!=='Review changes')fail(409,'No changes are waiting for approval.');
    releaseReservedStock();
    o.status='Declined';
   }else if(route==='/api/cancel'){
    if(!['Requested','Review changes','Ready for pickup'].includes(o.status))fail(409,'Only open pickup orders can be cancelled. Refresh to see the latest status.');
    if(!cancellationReasons.has(b.reason))fail(400,'Choose a cancellation reason.');
    if(o.status==='Review changes'||o.status==='Ready for pickup')releaseReservedStock();
    o.status='Cancelled';
    o.cancellation={reason:b.reason,staffId:actor.id,staffName:actor.username,at:new Date().toISOString()};
   }else if(route==='/api/pickup'){
    if(o.status!=='Ready for pickup')fail(409,'This order is not ready for pickup.');
    o.status='Collected';o.paidAtPickup=true;
   }
   save(next);return json(o);
  }catch(err){
   if(!err.status)console.error(err);
   if(!res.headersSent)json({error:err.status?err.message:'The demo could not save the change.'},err.status||500);
  }
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||3100);
 makeServer().listen(port,'127.0.0.1',()=>console.log('Market Day demo: http://127.0.0.1:'+port));
}
