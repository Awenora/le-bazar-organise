const edge=512, maxBytes=256*1024, cacheName='bazar-music-webp-v1';

export async function makeCoverThumbnail(source){
  const bitmap=await createImageBitmap(source);
  try{
    const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');
    context.imageSmoothingQuality='high';
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.84,.72,.6]){
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
      if(blob?.type!=='image/webp')throw Error('Miniature WebP indisponible sur cet appareil.');
      if(blob.size<=maxBytes)return blob;
    }
    throw Error('Miniature trop volumineuse.');
  }finally{bitmap.close();}
}

export function coverThumbnails({originalUrl,remoteUrl,storeRemote}){
  let account,allowed=new Set(),cache;
  const images=new Map(),drafts=new Map();
  function open(){return cache??=Promise.resolve().then(()=>caches.open(cacheName)).catch(()=>null);}
  function key(owner,path){
    return new URL('music/thumbnail-cache/'+encodeURIComponent(owner)+'/'+encodeURIComponent(path),document.baseURI).href;
  }
  async function fetchBlob(url){
    const response=await fetch(url);
    if(!response.ok)throw Error('Pochette indisponible.');
    return response.blob();
  }
  async function prune(owner,keep){
    const storage=await open();
    if(!storage)return;
    const prefix=key(owner,'');
    const requests=(await storage.keys()).filter(request=>request.url.startsWith(prefix));
    const keys=new Set([...keep].map(path=>key(owner,path)));
    await Promise.all(requests.filter(request=>!keys.has(request.url)).map(request=>storage.delete(request)));
  }
  function forget(path,entry){
    images.delete(path);
    entry.then(result=>URL.revokeObjectURL(result),()=>{});
  }
  function configure(owner,paths=[]){
    const previous=account;
    if(previous&&previous!==owner)void prune(previous,[]).catch(()=>{});
    if(previous!==owner)for(const [path,entry]of images)forget(path,entry);
    account=owner;allowed=new Set(paths);
    for(const [path,entry] of images)if(!allowed.has(path))forget(path,entry);
    for(const path of drafts.keys())if(!allowed.has(path))drafts.delete(path);
    if(owner)void prune(owner,allowed).catch(()=>{});
  }
  async function load(path,owner){
    const storage=await open(),address=key(owner,path);
    let blob=drafts.get(path),alreadyCached=false;
    if(blob)drafts.delete(path);
    else{
      const cached=await storage?.match(address).catch(()=>null);
      if(cached){blob=await cached.blob().catch(()=>null);alreadyCached=blob?.type==='image/webp'&&blob.size<=maxBytes;}
    }
    if(!blob){
      const remote=await remoteUrl?.(path).catch(()=>null);
      if(remote)blob=await fetchBlob(remote).catch(()=>null);
    }
    if(blob?.type!=='image/webp'||blob.size>maxBytes){
      blob=await makeCoverThumbnail(await fetchBlob(await originalUrl(path)));
      if(account===owner&&allowed.has(path))void storeRemote?.(path,blob).catch(()=>{});
    }
    if(account!==owner||!allowed.has(path))throw Error('Pochette retirÃ©e.');
    if(storage&&!alreadyCached){
      await storage.put(address,new Response(blob)).catch(()=>{});
      if(account!==owner||!allowed.has(path)){
        await storage.delete(address).catch(()=>{});
        throw Error('Pochette retirÃ©e.');
      }
    }
    return URL.createObjectURL(blob);
  }
  return {
    configure,
    remember(path,blob){
      if(!path||!blob)return;
      drafts.set(path,blob);
      void storeRemote?.(path,blob).catch(()=>{});
    },
    url(path){
      if(!account||!allowed.has(path))return Promise.reject(Error('Pochette inaccessible.'));
      if(!images.has(path)){
        const request=load(path,account).catch(error=>{
          if(images.get(path)===request)images.delete(path);
          throw error;
        });
        images.set(path,request);
      }
      return images.get(path);
    }
  };
}
