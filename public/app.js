const main=document.querySelector('#main'),notice=document.querySelector('#notice');
const key='market-day-buyer-v1';
function saved(k,fallback){try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{}}
let ids=saved(key,[]), cart=saved(key+'-cart',{}), state={products:[],orders:[]}, category='All', query='', buyer='', busy=false,timer;
let editing=null;
const categories=['All','Produce','Dairy & eggs','Pantry','Bakery'];
const price=x=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:Number.isInteger(x)?0:2,maximumFractionDigits:2}).format(x);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const byId=id=>state.products.find(p=>p.id===id);
const page=()=>['orders','desk','catalog'].includes(location.hash.slice(1))?location.hash.slice(1):'shop';
const stateClass=s=>['Requested','Review changes','Unavailable','Declined'].includes(s)?'warn':'';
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
 return rows.length?rows.map(p=>'<article class="product"><div class="art '+art[p.category]+'" aria-hidden="true">'+p.icon+'</div><h3>'+esc(p.name)+'</h3><small>'+esc(p.unit)+(p.stock?' · '+p.stock+' available':' · Sold out')+'</small><div class="price">'+price(p.price)+'</div><button type="button" data-add="'+p.id+'" aria-label="Add '+esc(p.name)+'" '+((cart[p.id]||0)>=p.stock?'disabled':'')+'>'+(p.stock?'Add':'Sold out')+'</button></article>').join(''):'<p class="empty">No products match that search.</p>';
}
function basket(){
 const list=Object.entries(cart).map(([id,qty])=>({p:byId(id),qty})).filter(x=>x.p&&x.qty>0);
 if(!list.length)return '<p class="empty">Add a product to start a pickup request.</p>';
 return list.map(({p,qty})=>'<div class="row line"><div><strong>'+esc(p.name)+'</strong><br><small>'+price(p.price*qty)+(p.hidden?' · No longer listed':qty>p.stock?' · Only '+p.stock+' available':'')+'</small></div><div class="controls"><button class="secondary" type="button" data-remove="'+p.id+'" aria-label="Remove one '+esc(p.name)+'">−</button><strong>'+qty+'</strong><button class="secondary" type="button" data-add="'+p.id+'" aria-label="Add one '+esc(p.name)+'" '+(p.hidden||qty>=p.stock?'disabled':'')+'>+</button></div></div>').join('')
 +'<div class="row total"><span>Estimated total</span><span>'+price(list.reduce((s,x)=>s+x.qty*Math.round(x.p.price*100),0)/100)+'</span></div><form id="request" class="stack"><label for="buyer">Demo name<small>Use a sample name, not personal details.</small></label><input id="buyer" name="buyer" placeholder="e.g. Demo Buyer" maxlength="40" required value="'+esc(buyer)+'"><button class="wide" '+(list.some(({p,qty})=>p.hidden||qty>p.stock)?'disabled':'')+'>Request pickup</button><small>Nothing is charged online. The shop checks stock first.</small></form>';
}
function renderShop(){
 main.innerHTML=hero('Neighborhood grocery · Pickup only','Your grocery list, ready for pickup.','Shop everyday essentials, then collect and pay after the store confirms your order.')
 +'<div class="layout"><section aria-label="Product catalog"><div class="catalog-top"><h2>Shop groceries</h2><input id="search" type="search" aria-label="Search groceries" placeholder="Search groceries…" value="'+esc(query)+'"></div><div class="chips">'+categories.map(c=>'<button type="button" data-category="'+esc(c)+'" aria-pressed="'+(category===c)+'">'+esc(c)+'</button>').join('')+'</div><div class="products" id="products">'+cards()+'</div></section><aside class="panel stack" aria-label="Basket"><h2>Your basket</h2>'+basket()+'</aside></div>';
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
 return '<article class="order"><div class="row"><h3>'+o.number+(desk?' · '+esc(o.name):'')+'</h3><span class="badge '+stateClass(o.status)+'">'+o.status+'</span></div>'+lines(o)+'<div class="row total"><span>'+(o.total===undefined?'Estimated total':o.paidAtPickup?'Paid at pickup':'Confirmed total')+'</span><span>'+price(o.total??o.estimate)+'</span></div>'+actions+'</article>';
}
function renderCatalog(){
 const product=editing?byId(editing):null;
 const choices=categories.slice(1).map(c=>'<option '+(product?.category===c?'selected':'')+'>'+esc(c)+'</option>').join('');
 const form='<form id="product-editor" class="stack"><h2 id="editor-title" tabindex="-1">'+(product?'Edit product':'Add a product')+'</h2>'
  +'<label for="product-name">Product name</label><input id="product-name" name="name" value="'+esc(product?.name)+'" placeholder="e.g. White sugar" maxlength="70" required>'
  +'<label for="product-category">Category</label><select id="product-category" name="category" required><option disabled '+(!product?'selected ':'')+'value="">Choose a category</option>'+choices+'</select>'
  +'<label for="product-unit">Pack size</label><input id="product-unit" name="unit" value="'+esc(product?.unit)+'" placeholder="e.g. 1 kg" maxlength="30" required>'
  +'<label for="product-price">Price (₹)</label><input id="product-price" name="price" type="number" min="0.01" max="100000" step="0.01" value="'+esc(product?.price)+'" required>'
  +(product?'<small>To change stock, use Available stock in the Shop Desk.</small>':'<label for="product-stock">Initial stock (packs)</label><input id="product-stock" name="stock" type="number" min="0" max="999" step="1" value="0" required>')
  +'<div class="controls"><button type="submit">'+(product?'Save changes':'Add product')+'</button>'+(product?'<button type="button" class="secondary" data-cancel-edit>Cancel edit</button>':'')+'</div></form>';
 const rows=state.products.map(p=>'<article class="line row"><div><h3>'+esc(p.name)+'</h3><small>'+esc(p.category)+' · '+esc(p.unit)+' · '+price(p.price)+'</small> <span class="badge '+(p.hidden?'warn':'')+'">'+(p.hidden?'Hidden':'Listed')+'</span></div><div class="controls"><button class="secondary" data-edit-product="'+esc(p.id)+'" aria-label="Edit '+esc(p.name)+'">Edit</button><button class="secondary" data-toggle-product="'+esc(p.id)+'" aria-label="'+(p.hidden?'Show':'Hide')+' '+esc(p.name)+'">'+(p.hidden?'Show':'Hide')+'</button></div></article>').join('');
 main.innerHTML=hero('Shop desk · Catalog','Manage products','Add grocery items or update prices and pack sizes. Changes apply to future orders.',true)
 +'<p class="desk-link"><a href="#desk">Back to pickup requests and stock</a></p><div class="layout catalog-layout"><aside class="panel" aria-label="Product editor">'+form+'</aside><section class="panel" aria-label="Catalog products"><h2>Catalog products</h2><p class="muted">Hidden products stay in the Shop Desk and in existing orders.</p>'+rows+'</section></div>';
}
function render(){
 const view=page();
 for(const k of ['shop','orders','desk']){const n=document.querySelector('#nav-'+k);if(k===view||(k==='desk'&&view==='catalog'))n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');}
 if(view==='shop')return renderShop();
 if(view==='catalog')return renderCatalog();
 if(view==='orders'){
  const orders=state.orders.filter(o=>ids.includes(o.id));main.innerHTML=hero('Buyer view','My pickup orders','Check what the shop confirmed and what to pay at pickup.',true)+'<section class="order-list" aria-label="My pickup orders">'+(orders.length?orders.map(o=>order(o)).join(''):'<p class="empty">No orders from this browser yet. <a href="#shop">Shop groceries</a> to place a sample request.</p>')+'</section>';return;
 }
 main.innerHTML=hero('Seller view · Demo only','Shop desk','Review pickup requests, confirm available stock, and record collection.',true)
 +'<p class="desk-link"><a href="#catalog">Manage products</a></p><div class="layout"><section class="order-list" aria-label="Pickup requests"><h2>Pickup requests</h2>'+(state.orders.length?state.orders.map(o=>order(o,true)).join(''):'<p class="empty">No requests yet. Place one from the Shop tab first.</p>')
 +'</section><aside class="panel stock"><h2>Available stock</h2><p class="muted">Set an item to 0 to simulate a sellout. Confirmed quantities are reserved.</p>'
 +state.products.map(p=>'<form class="row line" data-stock="'+p.id+'"><label for="stock-'+p.id+'">'+esc(p.name)+'</label><div class="controls"><input id="stock-'+p.id+'" name="stock" aria-label="'+esc(p.name)+' stock" type="number" value="'+p.stock+'" min="0" max="999" required><button class="secondary">Save</button></div></form>').join('')+'</aside></div>';
}
async function refresh(){state=await api('state');render();}
async function run(button,fn){
 if(busy)return;busy=true;if(button)button.disabled=true;
 try{await fn();}catch(e){message(e.message,true);}finally{busy=false;if(button?.isConnected)button.disabled=false;}
}
function repaintBasket(button){
 const label=button.getAttribute('aria-label');renderShop();
 const target=[...main.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===label&&!b.disabled);
 if(target)target.focus();else main.querySelector('#buyer')?.focus();
}
main.addEventListener('input',e=>{
 if(e.target.id==='search'){query=e.target.value;document.querySelector('#products').innerHTML=cards();}
 if(e.target.id==='buyer')buyer=e.target.value;
});
main.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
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
  if(f.id==='product-editor'){
   const payload={name:fd.get('name'),category:fd.get('category'),unit:fd.get('unit'),price:Number(fd.get('price'))};
   if(editing)payload.id=editing;else payload.stock=Number(fd.get('stock'));
   const added=!editing,product=await api('product',payload);
   editing=null;await refresh();message(product.name+(added?' added to the catalog.':' updated.'));
   document.querySelector('#editor-title')?.focus();
  }else if(f.id==='request'){
   let o;try{o=await api('request',{name:buyer,items:Object.entries(cart).map(([id,qty])=>({id,qty,price:byId(id)?.price}))});}
   catch(err){await refresh();throw err;}
   ids.push(o.id);save(key,ids);cart={};save(key+'-cart',cart);buyer='';await refresh();location.hash='orders';message(o.number+' sent to the shop.');
  }else if(f.dataset.stock){await api('stock',{id:f.dataset.stock,qty:Number(fd.get('stock'))});await refresh();message('Available stock updated.');
  }else if(f.dataset.review){const o=await api('review',{id:f.dataset.review,quantities:fd.getAll('q').map(Number)});await refresh();message(o.number+' · '+o.status);}
 });
});
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);refresh().catch(e=>message(e.message,true));});
refresh().catch(e=>{main.innerHTML='<p class="empty">Could not load the demo. Refresh after starting the local server.</p>';message(e.message,true);});
