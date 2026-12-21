// Keep a write recoverable when the smaller localStorage quota is exhausted.
export async function openCacheOverflow(storage,notify){
  if(typeof indexedDB==='undefined')return null;
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('bazar-cache-overflow',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('states',{keyPath:'key'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(Error('Sauvegarde temporaire indisponible.'));
  });
  function run(mode,action){
    return new Promise((resolve,reject)=>{
      const transaction=db.transaction('states',mode);
      const request=action(transaction.objectStore('states'));
      transaction.oncomplete=()=>resolve(request.result);
      transaction.onabort=transaction.onerror=()=>reject(transaction.error||request.error);
    });
  }
  const entries=new Map(),pending=new Map(),volatile=new Set();
  for(const record of await run('readonly',store=>store.getAll())){
    const base=storage.getItem(record.key);
    if(base===null||base===record.base)entries.set(record.key,record);
  }
  function queue(key,action){
    const ordered=(pending.get(key)||Promise.resolve()).catch(()=>{}).then(action);
    pending.set(key,ordered);
    ordered.then(()=>{
      if(pending.get(key)===ordered)pending.delete(key);
      notify();
    },notify);
    return ordered;
  }
  return {
    keys:()=>entries.keys(),
    get(key){
      const record=entries.get(key);
      if(!record)return null;
      const base=storage.getItem(key);
      return base===null||base===record.base?record.packed:null;
    },
    isPending:key=>volatile.has(key),
    async flush(key){
      let current;
      while((current=pending.get(key))){
        await current;
        if(pending.get(key)===current)pending.delete(key);
      }
    },
    save(key,packed){
      const base=storage.getItem(key),record={key,packed,base};
      entries.set(key,record);
      volatile.add(key);
      queue(key,async()=>{
        await run('readwrite',store=>store.put(record));
        if(entries.get(key)===record){
          volatile.delete(key);
          // The complete new state is durable before retiring the older copy.
          if(base!==null&&storage.getItem(key)===base){
            try{storage.removeItem(key);}catch{}
          }
        }
      });
    },
    forget(key){
      if(!entries.delete(key))return;
      volatile.delete(key);
      queue(key,()=>run('readwrite',store=>store.delete(key)));
    },
  };
}
