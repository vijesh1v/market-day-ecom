export function categoryAdmin(categories, products, esc){
 const options=current=>['text','number'].map(t=>'<option '+(t===current?'selected':'')+'>'+t+'</option>').join('');
 const add='<form class="stack" data-category-action="create"><h2>Add a category</h2><label for="new-category">Category name</label><input id="new-category" name="name" required maxlength="60" placeholder="e.g. Beverages"><button>Add category</button></form>';
 const cards=categories.map(c=>{
  const id=esc(c.id),name=esc(c.name),count=products.filter(p=>p.category===c.name).length;
  const fields=c.fields.map(f=>{
   const fid=esc(f.id),label=esc(f.label);
   return '<form class="field-row" data-category-action="update-field" data-category-id="'+id+'" data-field-id="'+fid+'"><label>Field name<input name="label" required maxlength="60" value="'+label+'"></label><label>Type<select name="type">'+options(f.type)+'</select></label><div class="controls"><button class="secondary" aria-label="Save field '+label+'">Save field</button><button class="secondary" type="button" data-cat-remove="remove-field" aria-label="Remove field '+label+'">Remove field</button></div></form>';
  }).join('');
  return '<section class="panel stack category-card"><div class="row"><h2>'+name+'</h2><span class="badge">'+count+' '+(count===1?'product':'products')+'</span></div>'
   +'<form class="field-row rename-row" data-category-action="update" data-category-id="'+id+'"><label>Category name<input name="name" required maxlength="60" value="'+name+'"></label><div class="controls"><button class="secondary" aria-label="Save name for '+name+'">Save name</button><button type="button" class="secondary" data-cat-remove="remove" '+(count?'disabled ':'')+'aria-label="Remove category '+name+'">Remove category</button></div></form>'
   +(count?'<small>Move all products to another category before removing this one.</small>':'')+'<h3>Product fields</h3>'+(fields||'<small>No custom fields yet.</small>')+
   '<form class="field-row" data-category-action="add-field" data-category-id="'+id+'"><label>New field name<input name="label" required maxlength="60" placeholder="e.g. Brand"></label><label>Type<select name="type">'+options('text')+'</select></label><button aria-label="Add field to '+name+'">Add field</button></form></section>';
 }).join('');
 return '<p class="desk-link"><a href="#desk">Back to Shop Desk</a> · <a href="#catalog">Manage products</a></p><div class="layout catalog-layout"><aside class="panel">'+add+'</aside><section class="order-list" aria-label="Categories">'+(cards||'<p class="empty">Add a category to start the catalog.</p>')+'</section></div>';
}
