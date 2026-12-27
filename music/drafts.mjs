function openDrafts(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('bazar-musique-brouillons',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export async function draftAccess(key,operation,value){
  const db=await openDrafts();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('drafts',operation==='get'?'readonly':'readwrite'),store=tx.objectStore('drafts');
      const request=operation==='get'?store.get(key):operation==='delete'?store.delete(key):store.put(value,key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=tx.onerror=()=>reject(tx.error||request.error);
    });
  }finally{db.close();}
}
