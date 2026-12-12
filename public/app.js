import { categoryAdmin, categoryOptions } from './category-ui.js';
import { defaultIcon } from './category-icons.js';
import { photoEditor, photoURL, preparePhoto } from './photo-ui.js';
const main=document.querySelector('#main'),notice=document.querySelector('#notice');
const key='market-day-buyer-v1';
function saved(k,fallback){try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{}}
let cart=saved(key+'-cart',{}), state={products:[],orders:[],categories:[],actor:null}, category='All', query='', busy=false,timer,refreshSeq=0;
let editing=null, selectedCategoryId='', categoryQuery='';
const categories=()=>['All',...state.categories.map(c=>c.name)];
const price=x=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:Number.isInteger(x)?0:2,maximumFractionDigits:2}).format(x);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const byId=id=>state.products.find(p=>p.id===id);
const page=()=>['orders','desk','catalog','categories','admin-login','employee-login','customer-login','sign-up'].includes(location.hash.slice(1))?location.hash.slice(1):'shop';
const isAdmin=()=>state.actor?.role==='admin';
const isStaff=()=>isAdmin()||state.actor?.role==='employee';
const isBuyer=()=>state.actor?.role==='customer';
const roles={'admin-login':'admin','employee-login':'employee','customer-login':'customer'};
const roleTitle={admin:'Admin',employee:'Employee',customer:'Customer'};
const accessLinks='<div class="controls"><a href="#admin-login">Admin sign-in</a><a href="#employee-login">Employee sign-in</a><a href="#customer-login">Customer sign-in</a></div>';
const stateClass=s=>['Requested','Review changes','Unavailable','Declined','Cancelled'].includes(s)?'warn':'';
function message(s,error=false){clearTimeout(timer);notice.className='notice'+(error?' error':'');notice.textContent=s;timer=setTimeout(()=>{notice.className='';notice.textContent='';},5500);}
async function api(path, payload){
 const res=await fetch('/api/'+path,payload===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const data=await res.json();if(!res.ok)throw new Error(data.error||'Something went wrong.');return data;
}
function hero(kicker,title,description,short=false){
 return '<section class="hero '+(short?'short':'')+'"><span class="eyebrow">'+kicker+'</span><h1>'+title+'</h1><p>'+description+'</p></section>';
}
function cards(){
 const rows=state.products.filter(p=>!p.hidden&&(category==='All'||p.category===category)&&p.name.toLowerCase().includes(query.toLowerCase().trim()));
 const art={Produce:'produce','Dairy & eggs':'dairy',Pantry:'pantry',Bakery:'bakery'};
 return rows.length?rows.map(p=>'<article class="product"><div class="art '+(art[p.category]||'produce')+'" aria-hidden="true">'+(p.photo?'<img alt="" loading="lazy" src="'+esc(photoURL(p.photo))+'">':esc(p.icon))+'</div><h3>'+esc(p.name)+'</h3><small>'+esc(p.unit)+(p.stock?' · '+p.stock+' available':' · Sold out')+'</small>'+productAttributes(p)+'<div class="price">'+price(p.price)+'</div><button type="button" data-add="'+p.id+'" aria-label="Add '+esc(p.name)+'" '+((cart[p.id]||0)>=p.stock?'disabled':'')+'>'+(p.stock?'Add':'Sold out')+'</button></article>').join(''):'<p class="empty">No products match that search.</p>';
}
function basket(){
 const list=Object.entries(cart).map(([id,qty])=>({p:byId(id),qty})).filter(x=>x.p&&x.qty>0);
 if(!list.length)return '<p class="empty">Add a product to start a pickup request.</p>';
 return list.map(({p,qty})=>'<div class="row line"><div><strong>'+esc(p.name)+'</strong><br><small>'+price(p.price*qty)+(p.hidden?' · No longer listed':qty>p.stock?' · Only '+p.stock+' available':'')+'</small></div><div class="controls"><button class="secondary" type="button" data-remove="'+p.id+'" aria-label="Remove one '+esc(p.name)+'">−</button><strong>'+qty+'</strong><button class="secondary" type="button" data-add="'+p.id+'" aria-label="Add one '+esc(p.name)+'" '+(p.hidden||qty>=p.stock?'disabled':'')+'>+</button></div></div>').join('')
 +'<div class="row total"><span>Estimated total</span><span>'+price(list.reduce((s,x)=>s+x.qty*Math.round(x.p.price*100),0)/100)+'</span></div>'
 +(isBuyer()?'<form id="request" class="stack"><button class="wide" '+(list.some(({p,qty})=>p.hidden||qty>p.stock)?'disabled':'')+'>Request pickup</button><small>Nothing is charged online. The shop checks stock first.</small></form>':'<p><a href="#customer-login">Sign in as a customer to request pickup</a></p>');
}
function categoryBanner(){
 const c=findCategory(category),url=photoURL(c?.photo);
 return url?'<div class="category-banner"><img alt="" src="'+esc(url)+'"><strong>'+esc(c.name)+'</strong></div>':'';
}
function renderShop(){
 main.innerHTML=hero('Neighborhood grocery · Pickup only','Your grocery list, ready for pickup.','Shop everyday essentials, then collect and pay after the store confirms your order.')
 +'<div class="layout"><section aria-label="Product catalog"><div class="catalog-top"><h2>Shop groceries</h2><input id="search" type="search" aria-label="Search groceries" placeholder="Search groceries…" value="'+esc(query)+'"></div><div class="chips">'+categories().map(c=>'<button type="button" data-category="'+esc(c)+'" aria-pressed="'+(category===c)+'">'+(c==='All'?'':'<span aria-hidden="true">'+esc(findCategory(c)?.icon??defaultIcon(c))+'</span> ')+esc(c)+'</button>').join('')+'</div>'+categoryBanner()+'<div class="products" id="products">'+cards()+'</div></section><aside class="panel stack" aria-label="Basket"><h2>Your basket</h2>'+basket()+'</aside></div>';
}
function lines(o){
 return o.items.map((item,i)=>{
  const actual=o.confirmed?.[i]?.qty;
  return '<div class="row line"><span>'+esc(item.name)+' <small>('+esc(item.unit)+')</small></span><small>'+item.qty+' requested'+(actual===undefined?'':' · '+actual+' confirmed')+'</small></div>';
 }).join('');
}
function order(o,desk=false){
 let actions='';
 if(desk&&o.status==='Requested'){
  actions='<form class="stack" data-review="'+o.id+'"><p class="muted">Confirm how many of each item you can pack. Enter 0 if sold out.</p>'+o.items.map((p,i)=>'<label class="row" for="q-'+o.number+'-'+i+'"><span>'+esc(p.name)+' <small>('+p.qty+' requested · '+byId(p.id).stock+' available)</small></span><input class="qty" id="q-'+o.number+'-'+i+'" name="q" type="number" min="0" max="'+Math.min(p.qty,byId(p.id).stock)+'" step="1" value="'+Math.min(p.qty,byId(p.id).stock)+'" required></label>').join('')+'<button>Confirm quantities and total</button></form>';
 }else if(desk&&o.status==='Ready for pickup'){
  actions='<button data-action="pickup" data-order="'+o.id+'">Mark collected and paid</button>';
 }else if(!desk&&o.status==='Review changes'){
  actions='<p class="muted">The shop could not fill every item. Review the confirmed quantities and total before you decide.</p><div class="controls"><button data-action="accept" data-order="'+o.id+'">Accept changes</button><button class="secondary" data-action="decline" data-order="'+o.id+'">Decline</button></div>';
 }else if(!desk&&o.status==='Ready for pickup'){
  actions='<p class="muted">Your order is ready. Give the shop your order number and pay at pickup.</p>';
 }else if(desk&&o.status==='Review changes'){
  actions='<p class="muted">Waiting for the buyer to accept the revised order.</p>';
 }
 if(desk&&['Requested','Review changes','Ready for pickup'].includes(o.status)){
  actions+='<details><summary>Cancel pickup</summary><form class="stack" data-cancel-order="'+esc(o.id)+'"><p class="muted">'+(o.status==='Requested'?'This request has no stock reserved.':'Confirmed items will go back to available stock.')+' The customer will see Cancelled.</p><label>Reason <select name="reason" required><option value="">Choose a reason</option><option>Buyer requested</option><option>Not collected</option><option>Shop unable to fulfil</option><option>Other</option></select></label><button type="submit" class="secondary">Confirm cancellation</button></form></details>';
 }else if(o.status==='Cancelled'){
  actions=desk&&o.cancellation?'<p class="muted">Cancelled by '+esc(o.cancellation.staffName)+' · '+esc(o.cancellation.reason)+' · '+esc(new Date(o.cancellation.at).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}))+'</p>':'<p class="muted">The shop cancelled this pickup. Nothing is due.</p>';
 }
 return '<article class="order"><div class="row"><h3>'+o.number+(desk?' · '+esc(o.name):'')+'</h3><span class="badge '+stateClass(o.status)+'">'+o.status+'</span></div>'+lines(o)+'<div class="row total"><span>'+(o.status==='Cancelled'?'Amount due':o.total===undefined?'Estimated total':o.paidAtPickup?'Paid at pickup':'Confirmed total')+'</span><span>'+price(o.status==='Cancelled'?0:o.total??o.estimate)+'</span></div>'+actions+'</article>';
}
const findCategory=name=>state.categories.find(c=>c.name===name);
function productAttributes(product){
 const fields=(findCategory(product.category)?.fields??[]).filter(f=>product.attributes?.[f.id]!==undefined);
 return fields.length?'<dl class="attributes">'+fields.map(f=>'<div><dt>'+esc(f.label)+'</dt><dd>'+esc(product.attributes[f.id])+'</dd></div>').join('')+'</dl>':'';
}
function attributeInputs(name,product){
 return (findCategory(name)?.fields??[]).map(f=>{
  const id='attribute-'+esc(f.id),value=product?.category===name?product.attributes?.[f.id]:'';
  return '<label for="'+id+'">'+esc(f.label)+' <small>(optional)</small></label><input id="'+id+'" name="'+id+'" '+(f.type==='number'?'type="number" step="any"':'type="text" maxlength="120"')+' value="'+esc(value)+'">';
 }).join('');
}
function renderCatalog(){
 const product=editing?byId(editing):null;
 const choices=categories().slice(1).map(c=>'<option '+(product?.category===c?'selected':'')+'>'+esc(c)+'</option>').join('');
 const icon=product?(findCategory(product.category)?.icon??defaultIcon(product.category)):'';
 const form='<form id="product-editor" class="stack"><h2 id="editor-title" tabindex="-1">'+(product?'Edit product':'Add a product')+'</h2>'
  +'<label for="product-name">Product name</label><input id="product-name" name="name" value="'+esc(product?.name)+'" placeholder="e.g. White sugar" maxlength="70" required>'
  +'<label for="product-category">Category <span id="product-category-icon" class="category-icon" aria-hidden="true">'+esc(icon)+'</span></label><select id="product-category" name="category" required><option disabled '+(!product?'selected ':'')+'value="">Choose a category</option>'+choices+'</select><div id="product-attributes" class="stack">'+attributeInputs(product?.category,product)+'</div>'
  +'<label for="product-unit">Pack size</label><input id="product-unit" name="unit" value="'+esc(product?.unit)+'" placeholder="e.g. 1 kg" maxlength="30" required>'
  +'<label for="product-price">Price (₹)</label><input id="product-price" name="price" type="number" min="0.01" max="100000" step="0.01" value="'+esc(product?.price)+'" required>'
  +(product?'<small>To change stock, use Available stock in the Shop Desk.</small>':'<label for="product-stock">Initial stock (packs)</label><input id="product-stock" name="stock" type="number" min="0" max="999" step="1" value="0" required>')
  +'<div class="controls"><button type="submit">'+(product?'Save changes':'Add product')+'</button>'+(product?'<button type="button" class="secondary" data-cancel-edit>Cancel edit</button>':'')+'</div></form>';
 const rows=state.products.map(p=>'<article class="line row"><div><h3>'+esc(p.name)+'</h3><small>'+esc(p.category)+' · '+esc(p.unit)+' · '+price(p.price)+'</small> <span class="badge '+(p.hidden?'warn':'')+'">'+(p.hidden?'Hidden':'Listed')+'</span></div><div class="controls"><button class="secondary" data-edit-product="'+esc(p.id)+'" aria-label="Edit '+esc(p.name)+'">Edit</button><button class="secondary" data-toggle-product="'+esc(p.id)+'" aria-label="'+(p.hidden?'Show':'Hide')+' '+esc(p.name)+'">'+(p.hidden?'Show':'Hide')+'</button></div></article>').join('');
 main.innerHTML=hero('Shop desk · Catalog','Manage products','Add grocery items or update prices and pack sizes. Changes apply to future orders.',true)
 +'<p class="desk-link"><a href="#desk">Back to pickup requests and stock</a></p><div class="layout catalog-layout"><aside class="panel" aria-label="Product editor">'+form+(product?photoEditor('product',product,esc):'<p class="muted photo-hint">Save the product first, then use Edit to add a photo.</p>')+'</aside><section class="panel" aria-label="Catalog products"><h2>Catalog products</h2><p class="muted">Hidden products stay in the Shop Desk and in existing orders.</p>'+rows+'</section></div>';
}
function renderLogin(view){
 const signup=view==='sign-up',role=roles[view]||'customer';
 const title=signup?'Create a customer account':roleTitle[role]+' sign-in';
 const description=signup?'Choose a demo username. Do not reuse a personal password.':role==='customer'?'Sign in to request pickup and view your own orders.':'Use your locally created '+role+' account.';
 main.innerHTML=hero('Market Day · Account access',title,description,true)
 +'<section class="panel access-panel"><form id="auth-form" class="stack" data-mode="'+(signup?'signup':'login')+'" data-role="'+role+'"><label for="login-user">Username</label><input id="login-user" name="username" autocomplete="username" maxlength="32" required>'
 +'<label for="login-password">Password</label><input type="password" id="login-password" name="password" autocomplete="'+(signup?'new-password':'current-password')+'" maxlength="128" '+(signup?'minlength="12" ':'')+'required>'
 +(signup?'<small>Use at least 12 characters.</small>':'')+'<button>'+(signup?'Create account':'Sign in')+'</button></form>'
 +(view==='customer-login'?'<p><a href="#sign-up">Create a customer account</a></p>':signup?'<p><a href="#customer-login">Back to customer sign-in</a></p>':'')+'</section>';
}
function render(){
 const view=page();
 const account=document.querySelector('#account');
 account.innerHTML=state.actor?'<span>'+esc(state.actor.username)+' · '+roleTitle[state.actor.role]+'</span> <button type="button" id="logout" class="secondary">Sign out</button>':'<a href="#customer-login">Customer sign-in</a>';
 if(roles[view]||view==='sign-up')return renderLogin(view);
 for(const k of ['shop','orders','desk']){const n=document.querySelector('#nav-'+k);if(k===view||(k==='desk'&&view==='catalog'))n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');}
 if(view==='shop')return renderShop();
 if(['desk','catalog','categories'].includes(view)&&!isStaff()){
  main.innerHTML=hero('Market Day · Staff','Shop Desk','Employees handle orders and stock. Admins also manage the catalog.',true)+'<div class="panel access-panel">'+accessLinks+'</div>';return;
 }
 if(['catalog','categories'].includes(view)&&!isAdmin()){
  main.innerHTML=hero('Market Day · Admin','Admin access required','Product and category changes are reserved for admins.',true)+'<p><a href="#admin-login">Admin sign-in</a></p>';return;
 }
 if(view==='catalog')return renderCatalog();
 if(view==='categories'){
  main.innerHTML=hero('Shop desk · Catalog','Manage categories','Add categories and choose the product details each one collects.',true)+categoryAdmin(state.categories,state.products,esc,selectedCategoryId,categoryQuery);return;
 }
 if(view==='orders'){
  if(!isBuyer()){main.innerHTML=hero('Market Day · Customer','My pickup orders','Sign in as a customer to see your pickup requests.',true)+'<p><a href="#customer-login">Customer sign-in</a></p>';return;}
  const orders=state.orders;main.innerHTML=hero('Buyer view','My pickup orders','Check what the shop confirmed and what to pay at pickup.',true)+'<section class="order-list" aria-label="My pickup orders">'+(orders.length?orders.map(o=>order(o)).join(''):'<p class="empty">No orders for this account yet. <a href="#shop">Shop groceries</a> to place a sample request.</p>')+'</section>';return;
 }
 main.innerHTML=hero('Seller view · Demo only','Shop desk','Review pickup requests, confirm available stock, and record collection.',true)
 +(isAdmin()?'<p class="desk-link"><a href="#catalog">Manage products</a> · <a href="#categories">Manage categories</a></p>':'')+'<div class="layout"><section class="order-list" aria-label="Pickup requests"><h2>Pickup requests</h2>'+(state.orders.length?state.orders.map(o=>order(o,true)).join(''):'<p class="empty">No requests yet. Place one from the Shop tab first.</p>')
 +'</section><aside class="panel stock"><h2>Available stock</h2><p class="muted">Enter the quantity available for new orders. Do not include packs already reserved for confirmed pickups.</p>'
 +state.products.map(p=>'<form class="row line" data-stock="'+p.id+'"><label for="stock-'+p.id+'">'+esc(p.name)+'</label><div class="controls"><input id="stock-'+p.id+'" name="stock" aria-label="'+esc(p.name)+' stock" type="number" value="'+p.stock+'" min="0" max="999" required><button class="secondary">Save</button></div></form>').join('')+'</aside></div>';
}
async function refresh(){
 const seq=++refreshSeq,next=await api('state');if(seq!==refreshSeq)return;
 state=next;if(!categories().includes(category))category='All';render();
}
document.querySelector('#account').addEventListener('click',e=>{
 if(e.target.id==='logout')run(e.target,async()=>{await api('logout',{});cart={};save(key+'-cart',cart);await refresh();location.hash='shop';message('Signed out.');});
});
async function run(button,fn){
 if(busy)return;busy=true;if(button)button.disabled=true;
 try{await fn();}catch(e){message(e.message,true);}finally{busy=false;if(button?.isConnected)button.disabled=false;}
}
function repaintBasket(button){
 const label=button.getAttribute('aria-label');renderShop();
 const target=[...main.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===label&&!b.disabled);
 if(target)target.focus();else main.querySelector('#request button')?.focus();
}
main.addEventListener('change',e=>{
 if(e.target.id==='active-category'){
  selectedCategoryId=e.target.value;render();document.querySelector('#active-category')?.focus();
 }
 if(e.target.id==='product-category'){
  document.querySelector('#product-attributes').innerHTML=attributeInputs(e.target.value,editing?byId(editing):null);
  document.querySelector('#product-category-icon').textContent=findCategory(e.target.value)?.icon??defaultIcon(e.target.value);
 }
});
main.addEventListener('input',e=>{
 if(e.target.id==='category-search'){
  categoryQuery=e.target.value;
  document.querySelector('#active-category').innerHTML=categoryOptions(state.categories,selectedCategoryId,categoryQuery,esc);
 }
 if(e.target.id==='search'){query=e.target.value;document.querySelector('#products').innerHTML=cards();}

});
main.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-photo-remove')){
  const f=b.closest('form');
  if(confirm('Remove this image?'))run(b,async()=>{
   await api('image',{kind:f.dataset.photoKind,ownerId:f.dataset.photoOwner,remove:true});
   await refresh();message('Image removed.');
  });return;
 }
 if(b.dataset.catRemove){
  const f=b.closest('form'),action=b.dataset.catRemove;
  if(confirm(action==='remove-field'?'Remove this field and its values from current products?':'Remove this empty category?'))run(b,async()=>{
   await api('category',{action,id:f.dataset.categoryId,fieldId:f.dataset.fieldId});
   if(action==='remove')selectedCategoryId='';
   await refresh();message(action==='remove-field'?'Field removed.':'Category removed.');
  });return;
 }
 if(b.dataset.editProduct){editing=b.dataset.editProduct;renderCatalog();document.querySelector('#editor-title').focus();return;}
 if(b.hasAttribute('data-cancel-edit')){editing=null;renderCatalog();document.querySelector('#editor-title').focus();return;}
 if(b.dataset.toggleProduct){
  const product=byId(b.dataset.toggleProduct);
  run(b,async()=>{
   const updated=await api('visibility',{id:product.id,hidden:!product.hidden});
   state.products=state.products.map(p=>p.id===updated.id?updated:p);
   // Update the row without replacing an unfinished product form.
   const row=b.closest('article'),badge=row.querySelector('.badge');
   badge.textContent=updated.hidden?'Hidden':'Listed';badge.classList.toggle('warn',updated.hidden);
   b.textContent=updated.hidden?'Show':'Hide';b.setAttribute('aria-label',b.textContent+' '+updated.name);
   message(updated.name+(updated.hidden?' hidden from the storefront.':' listed on the storefront.'));
  });return;
 }
 if(b.dataset.category){category=b.dataset.category;renderShop();[...main.querySelectorAll('[data-category]')].find(x=>x.dataset.category===category)?.focus();return;}
 const id=b.dataset.add||b.dataset.remove;
 if(id){
  const qty=cart[id]||0;
  if(b.dataset.add&&(byId(id).hidden||qty>=byId(id).stock))return;
  cart[id]=Math.max(0,qty+(b.dataset.add?1:-1));if(!cart[id])delete cart[id];save(key+'-cart',cart);repaintBasket(b);return;
 }
 if(b.dataset.action)run(b,async()=>{const o=await api(b.dataset.action,{id:b.dataset.order});await refresh();message(o.number+' · '+o.status);});
});
main.addEventListener('submit',e=>{
 e.preventDefault();const f=e.target,fd=new FormData(f);
 run(e.submitter,async()=>{
  if(f.dataset.cancelOrder){
   try{const o=await api('cancel',{id:f.dataset.cancelOrder,reason:fd.get('reason')});await refresh();message(o.number+' · '+o.status);}
   catch(err){await refresh().catch(()=>{});throw err;}
   return;
  }
  if(f.id==='auth-form'){
   const {mode,role}=f.dataset;
   await api(mode,{username:fd.get('username'),password:fd.get('password'),role});
   if(mode==='signup'){location.hash='customer-login';message('Customer account created. You can sign in now.');}
   else{await refresh();location.hash=role==='customer'?'shop':'desk';message('Signed in as '+roleTitle[role]+'.');}
  }else if(f.dataset.photoKind){
   const data=await preparePhoto(fd.get('image'));
   await api('image',{kind:f.dataset.photoKind,ownerId:f.dataset.photoOwner,data});
   await refresh();message('Image saved.');
  }else if(f.dataset.categoryAction){
   const saved=await api('category',{action:f.dataset.categoryAction,id:f.dataset.categoryId,fieldId:f.dataset.fieldId,...Object.fromEntries(fd)});
   selectedCategoryId=saved.id??selectedCategoryId;
   if(f.dataset.categoryAction==='create')categoryQuery='';
   await refresh();message('Category saved.');
  }else if(f.id==='product-editor'){
   const payload={name:fd.get('name'),category:fd.get('category'),unit:fd.get('unit'),price:Number(fd.get('price'))};
   payload.attributes=Object.fromEntries([...fd].filter(([key])=>key.startsWith('attribute-')).map(([key,value])=>[key.slice(10),value]));
   if(editing)payload.id=editing;else payload.stock=Number(fd.get('stock'));
   const added=!editing,product=await api('product',payload);
   editing=null;await refresh();message(product.name+(added?' added to the catalog.':' updated.'));
   document.querySelector('#editor-title')?.focus();
  }else if(f.id==='request'){
   let o;try{o=await api('request',{items:Object.entries(cart).filter(([id,qty])=>byId(id)&&qty>0).map(([id,qty])=>({id,qty,price:byId(id).price}))});}
   catch(err){await refresh();throw err;}
   cart={};save(key+'-cart',cart);await refresh();location.hash='orders';message(o.number+' sent to the shop.');
  }else if(f.dataset.stock){await api('stock',{id:f.dataset.stock,qty:Number(fd.get('stock'))});await refresh();message('Available stock updated.');
  }else if(f.dataset.review){const o=await api('review',{id:f.dataset.review,quantities:fd.getAll('q').map(Number)});await refresh();message(o.number+' · '+o.status);}
 });
});
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);if(!roles[page()]&&page()!=='sign-up')refresh().catch(e=>message(e.message,true));});
refresh().catch(e=>{main.innerHTML='<p class="empty">Could not load the demo. Refresh after starting the local server.</p>';message(e.message,true);});
