import { icons, defaultIcon } from './category-icons.js';
import { photoEditor } from './photo-ui.js';
export function categoryAdmin(categories, products, esc, selectedId, query){
 const options=current=>['text','number'].map(t=>'<option '+(t===current?'selected':'')+'>'+t+'</option>').join('');
 const add='<form class="stack" data-category-action="create"><h2>Add a category</h2><label for="new-category">Category name</label><input id="new-category" name="name" required maxlength="60" placeholder="e.g. Beverages"><button>Add category</button></form>';
 const cards=categories.filter(c=>c.id===selectedId).map(c=>{
  const id=esc(c.id),name=esc(c.name),icon=c.icon??defaultIcon(c.name),count=products.filter(p=>p.category===c.name).length;
  const fields=c.fields.map(f=>{
   const fid=esc(f.id),label=esc(f.label);
   return '<form class="field-row" data-category-action="update-field" data-category-id="'+id+'" data-field-id="'+fid+'"><label>Field name<input name="label" required maxlength="60" value="'+label+'"></label><label>Type<select name="type">'+options(f.type)+'</select></label><div class="controls"><button class="secondary" aria-label="Save field '+label+'">Save field</button><button class="secondary" type="button" data-cat-remove="remove-field" aria-label="Remove field '+label+'">Remove field</button></div></form>';
  }).join('');
  return '<section class="panel stack category-card"><div class="row"><h2><span aria-hidden="true" class="category-icon">'+esc(icon)+'</span> '+name+'</h2><span class="badge">'+count+' '+(count===1?'product':'products')+'</span></div>'
   +'<form class="field-row rename-row" data-category-action="update" data-category-id="'+id+'"><label>Category name<input name="name" required maxlength="60" value="'+name+'"></label><div class="controls"><button class="secondary" aria-label="Save name for '+name+'">Save name</button><button type="button" class="secondary" data-cat-remove="remove" '+(count?'disabled ':'')+'aria-label="Remove category '+name+'">Remove category</button></div></form>'
   +'<form class="row edit-icon" data-category-action="set-icon" data-category-id="'+id+'"><label for="edit-category-icon">Category icon<select name="icon" id="edit-category-icon">'+icons.map(([emoji,label])=>'<option value="'+esc(emoji)+'" '+(emoji===icon?'selected':'')+'>'+esc(emoji+' '+label)+'</option>').join('')+'</select></label><button class="secondary">Save icon</button></form>'
   +photoEditor('category',c,esc)
   +(count?'<small>Move all products to another category before removing this one.</small>':'')+'<h3>Product fields</h3>'+(fields||'<small>No custom fields yet.</small>')+
   '<form class="field-row" data-category-action="add-field" data-category-id="'+id+'"><label>New field name<input name="label" required maxlength="60" placeholder="e.g. Brand"></label><label>Type<select name="type">'+options('text')+'</select></label><button aria-label="Add field to '+name+'">Add field</button></form></section>';
 }).join('');
 const picker='<section class="panel stack category-picker" aria-label="Choose a category"><label for="category-search">Filter categories</label><input id="category-search" type="search" value="'+esc(query)+'" placeholder="Type a category name"><label for="active-category">Category to edit</label><select id="active-category">'+categoryOptions(categories,selectedId,query,esc)+'</select></section>';
 return '<p class="desk-link"><a href="#desk">Back to Shop Desk</a> · <a href="#catalog">Manage products</a></p><div class="layout catalog-layout"><aside class="panel">'+add+'</aside><section class="order-list" aria-label="Categories">'+picker+(cards||'<p class="empty">Choose a category to edit, or add a new one.</p>')+'</section></div>';
}

export function categoryOptions(categories, selected, query, esc){
 const term=query.trim().toLowerCase();
 const matching=categories.filter(c=>c.id===selected||!term||c.name.toLowerCase().includes(term)).sort((a,b)=>a.name.localeCompare(b.name));
 return '<option value="">Choose a category</option>'+matching.map(c=>'<option value="'+esc(c.id)+'" '+(c.id===selected?'selected':'')+'>'+esc((c.icon??defaultIcon(c.name))+' '+c.name)+'</option>').join('');
}
