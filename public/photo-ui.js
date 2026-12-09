const limit=2*1024*1024;
export function photoURL(photo){return photo?.id?'/api/image/'+encodeURIComponent(photo.id):'';}
export function photoEditor(kind,item,esc){
 const url=photoURL(item.photo), photoLabel=kind==='category'?'Category image':'Product image';
 return '<section class="photo-editor stack" aria-label="'+photoLabel+'"><h3>'+photoLabel+'</h3>'
  +(url?'<img class="photo-preview" src="'+esc(url)+'" alt="'+esc(item.name)+' photo">':'<small>No image yet. The catalog uses its icon instead.</small>')
  +'<form class="stack" data-photo-kind="'+kind+'" data-photo-owner="'+esc(item.id)+'"><label>'+photoLabel+' file<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required></label><small>JPEG, PNG or WebP, up to 2 MB.</small><div class="controls"><button type="submit">'+(url?'Replace image':'Upload image')+'</button>'
  +(url?'<button type="button" class="secondary" data-photo-remove>Remove image</button>':'')+'</div></form></section>';
}
export async function preparePhoto(file){
 if(!file||!file.size||file.size>limit||!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPEG, PNG or WebP image up to 2 MB.');
 let img;
 try{img=await createImageBitmap(file);}
 catch{throw new Error('That file could not be opened as an image.');}
 try{
  const scale=Math.min(1,1200/Math.max(img.width,img.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.86));
  if(!blob||blob.type!=='image/webp'||blob.size>limit)throw new Error('This image could not be resized. Try a smaller image.');
  return await new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('Could not read the image.'));
   reader.readAsDataURL(blob);
  });
 }finally{img.close();}
}
