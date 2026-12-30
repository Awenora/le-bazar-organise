import {inflate} from './records.mjs?v=synchronisation-comparaison-1';

// Previously shared photos are display references, not pending uploads.
export function pendingMedia(view,confirmedRows,sources,isRecipePhotoUrl){
  const records=confirmedRows.filter(row=>!row.deleted&&['recipes','profileAvatars'].includes(row.path[0]));
  const confirmed=inflate(new Map(records.map(row=>[JSON.stringify(row.path),row.payload])));
  const photos=new Map((confirmed.recipes||[]).map(recipe=>[recipe.id,recipe.photo]));
  const images=[];
  view.recipes?.forEach((recipe,index)=>{
    const value=recipe.photo;
    if(value&&value!==photos.get(recipe.id)&&!sources.has(value)&&!isRecipePhotoUrl?.(value)){
      images.push({value,path:['recipes',String(index),'photo'],recipeId:recipe.id});
    }
  });
  for(const [id,value] of Object.entries(view.profileAvatars||{})){
    if(typeof value==='string'&&value!==confirmed.profileAvatars?.[id]&&!sources.has(value)){
      images.push({value,path:['profileAvatars',id]});
    }
  }
  return images;
}

// Rendering resolver only. Never writes temporary URLs into business data.
async function mediaDigest(bytes){
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function inlineAvatarDigest(source){
  const match=typeof source==='string'&&source.match(/^data:image\/[\w.+-]+;base64,([a-z0-9+/=]+)$/i);
  if(!match)return null;
  try{return await mediaDigest(Uint8Array.from(atob(match[1]),char=>char.charCodeAt(0)));}
  catch{return null;}
}

export class PrivateMedia {
  constructor(backend,getView,storage,storageKey){this.backend=backend;this.getView=getView;this.storage=storage;this.storageKey=storageKey;this.sources=new Map();this.urls=new Map();this.inflight=new Map();}
  async initialize(){
    let list;
    try{list=await this.backend.media();this.storage?.setItem(this.storageKey,JSON.stringify(list));}
    catch(error){const cached=this.storage?.getItem(this.storageKey);if(!cached)throw error;list=JSON.parse(cached);}
    let view;
    const avatarDigests=new Map();
    for(const item of list.filter(x=>!x.deleted_at))for(const ref of item.source_references||[]){
      let original=ref.originalReference;
      if(original==='inline-preserved-in-shared-data'){
        original=view??=this.getView();if(ref.recipeId)original=original.recipes?.find(r=>r.id===ref.recipeId)?.photo;
        else for(const part of ref.path||[])original=original?.[part];
        // The same profile path can still be listed on earlier avatar uploads.
        if(ref.path?.[0]==='profileAvatars'){
          if(!avatarDigests.has(original))avatarDigests.set(original,inlineAvatarDigest(original));
          if(await avatarDigests.get(original)!==item.sha256)continue;
        }
      }
      if(typeof original==='string')this.sources.set(original,item);
    }
    this.scan?.(document.body);
  }
  async url(original){
    const item=this.sources.get(original);if(!item)return original;
    return this.objectUrl(item.object_path,item.sha256,Number(item.byte_size),item.mime_type);
  }
  async objectUrl(path,hash,byteSize,mime){
    if(this.urls.has(hash))return this.urls.get(hash);
    if(!this.inflight.has(hash))this.inflight.set(hash,(async()=>{
      const cache=await caches.open('bazar-private-media-v1').catch(()=>null);
      const cacheKey=new URL('./cached/'+hash,location.href).href;
      const response=await cache?.match(cacheKey).catch(()=>null),blob=response?await response.blob():await this.backend.download(path);
      const bytes=await blob.arrayBuffer(),digest=await mediaDigest(bytes);
      if(digest!==hash||byteSize!==undefined&&bytes.byteLength!==byteSize)throw Error('Image privée différente : affichage bloqué.');
      if(cache&&!response)await cache.put(cacheKey,new Response(blob,{headers:{'Content-Type':mime||blob.type}})).catch(()=>{});
      const result=URL.createObjectURL(blob);this.urls.set(hash,result);return result;
    })().finally(()=>this.inflight.delete(hash)));
    return this.inflight.get(hash);
  }
  start(){
    const apply=(node,deep=true)=>{
      if(node.nodeType!==1)return;
      const items=deep?[node,...node.querySelectorAll('img,[style]')]:[node];
      for(const el of items){
        const src=el.getAttribute('src');
        if(src&&this.sources.has(src)){this.url(src).then(url=>{if(el.getAttribute('src')===src)el.setAttribute('src',url);}).catch(()=>{});}
        const style=el.getAttribute('style');if(!style||!style.includes('url('))continue;
        for(const [source]of this.sources)if(style.includes(source))this.url(source).then(url=>{
          const current=el.getAttribute('style');if(current?.includes(source))el.setAttribute('style',current.split(source).join(url));
        }).catch(()=>{});
      }
    };
    this.scan=apply;apply(document.body);this.observer=new MutationObserver(records=>{for(const r of records){if(r.type==='attributes')apply(r.target,false);else for(const node of r.addedNodes)apply(node);}});
    this.observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['src','style']});
  }
}
