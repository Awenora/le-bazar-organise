import {config} from './config.mjs';
import {CloudEngine} from './engine.mjs?v=sync-sans-interruption';
import {equal} from './records.mjs?v=synchronisation-comparaison-1';
import {createBackend} from './backend.mjs?v=sync-batches';
import {PrivateMedia,pendingMedia} from './media.mjs?v=illustrations-mensuelles';
import {encodeCache,decodeCache} from './cache-codec.mjs?v=perf-cache';
import {encodeFamilyCache,decodeFamilyCache,createStockCacheEncoder} from './family-cache.mjs?v=stock-sauvegarde-ciblee';
import {openCacheOverflow} from './cache-overflow.mjs';
import {applyPublicationVisuals} from './publication-visuals.mjs?v=mobile-start';
import {applyAllMonthVisuals} from './publication-seasonal-visuals.mjs?v=mobile-start';
import {courseWeekSelection,applyCourseWeekSelection,recoverCourseSelections} from './course-selection-journal.mjs';
const recipeImport=()=>import('./recipe-import-client.mjs?v=edge-import-20261030-2');
// The mobile markup and desktop header are incompatible above this breakpoint.
const forcedPhone=new URLSearchParams(location.search).get('affichage')==='telephone';
const shortScreenSide=Math.min(screen.width,screen.height);
const tablet=!forcedPhone&&navigator.maxTouchPoints>0&&shortScreenSide>=600&&shortScreenSide<=1100;
const mobile=matchMedia('(max-width:950px)').matches&&(forcedPhone||!tablet&&(
  navigator.userAgentData?.mobile===true||/iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent)||
  (navigator.maxTouchPoints>0&&shortScreenSide<=600)));
window.BAZAR_PHONE=mobile;
document.documentElement.classList.toggle('tablet-layout',tablet);
const unattendedSync=mobile||tablet||/Android|iPad|iPhone|iPod/i.test(navigator.userAgent)||
  navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1||
  (matchMedia('(pointer:coarse)').matches&&navigator.maxTouchPoints>0&&Math.min(screen.width,screen.height)<=1100);
const scripts=[...document.querySelectorAll('script[data-cloud-src]')];
const deferredCatalogue=mobile&&scripts.find(script=>script.hasAttribute('data-cloud-catalogue'));
const criticalScripts=scripts.filter(script=>script!==deferredCatalogue);
function install(script){
  return new Promise((resolve,reject)=>{
    const node=document.createElement('script');
    node.async=false;node.src=script.dataset.cloudSrc;node.onload=resolve;
    node.onerror=()=>{node.remove();reject(Error('Impossible de charger '+script.src));};
    document.body.append(node);
  });
}
function prepareVisualState(state){
  const next={...state,local:structuredClone(state.local)};
  const layout=applyPublicationVisuals(next),season=applyAllMonthVisuals(next);
  return layout||season?next:state;
}
const hasLibrary=rows=>rows?.some(r=>!r.deleted&&r.path.length===1&&r.path[0]==='recipes');
// Fetch classic scripts together, but retain their original execution order below.
// Preloads contain only public code; no family record is requested before login.
for(const paused of criticalScripts){
  const preload=document.createElement('link');preload.rel='preload';preload.as='script';
  preload.href=paused.dataset.cloudSrc;document.head.append(preload);
}
const native={get:Storage.prototype.getItem,set:Storage.prototype.setItem,remove:Storage.prototype.removeItem};
const isLegacyCache=k=>k.startsWith('bazar-cloud-cache:');
const isCompactCache=k=>k.startsWith('bazar-cloud-cache-v2:');
const isCache=k=>isLegacyCache(k)||isCompactCache(k);
const removalSnapshotKey='bazar-organise-last-removal';
let cacheOverflow;
function writeFamilyCache(key,packed){
  try{return native.set.call(localStorage,key,packed);}
  catch(error){
    if(error.name!=='QuotaExceededError')throw error;
    // Preserve the undo snapshot byte for byte while making room for the family cache.
    const snapshot=native.get.call(localStorage,removalSnapshotKey);
    if(!snapshot||!snapshot.startsWith('{'))throw error;
    const compact=encodeCache(snapshot);
    if(compact.length>=snapshot.length)throw error;
    native.set.call(localStorage,removalSnapshotKey,compact);
    return native.set.call(localStorage,key,packed);
  }
}
const encodeStockCache=createStockCacheEncoder();
const store={
 writeStockState(k,state){
  if(!isCompactCache(k))return false;
  try{
   native.set.call(localStorage,k,encodeStockCache(state));
   cacheOverflow?.forget(k);
   return true;
  }catch(error){
   if(error.name!=='QuotaExceededError')throw error;
   return false;
  }
 },
 flush:k=>cacheOverflow?.flush(k),getItem:k=>{const raw=cacheOverflow?.get(k)??native.get.call(localStorage,k);return isCompactCache(k)?decodeFamilyCache(raw):isLegacyCache(k)?decodeCache(raw):raw;},setItem:(k,v)=>{
  if(!isCache(k))return native.set.call(localStorage,k,v);
  // The compact JSON fallback stays available for phone Courses edits.
  if(document.documentElement.classList.contains('phone-appearance-locked')&&window.BazarCloud?.currentPage?.()==='Courses'){
    try{
      native.set.call(localStorage,k,isCompactCache(k)?encodeFamilyCache(v,{compress:false}):v);
      cacheOverflow?.forget(k);
      return;
    }
    catch(error){if(error.name!=='QuotaExceededError')throw error;}
  }
  const packed=isCompactCache(k)?encodeFamilyCache(v):encodeCache(v);
  try{
    writeFamilyCache(k,packed);
    cacheOverflow?.forget(k);
  }catch(error){
    if(error.name!=='QuotaExceededError'||!cacheOverflow)throw error;
    cacheOverflow.save(k,packed);
  }
}};
function cacheFirstDownload(engine,storageKey){
  const state=engine.state;
  const untouched=()=>engine.state===state&&native.get.call(localStorage,storageKey)===null;
  const fallback=()=>{
    const save=()=>{try{if(untouched())engine.persist(state);}catch{}};
    if(typeof requestIdleCallback==='function')requestIdleCallback(save,{timeout:5000});
    else setTimeout(save,1000);
  };
  try{
    const worker=new Worker(new URL('./download-cache-worker.mjs?v=durable-cache',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      worker.terminate();
      if(data.error){fallback();return;}
      // An edit or a newer download always wins over this first server copy.
      try{if(untouched()){writeFamilyCache(storageKey,data.packed);engine.hasDurableState=true;}}catch{fallback();}
    };
    worker.onerror=()=>{worker.terminate();fallback();};
    worker.postMessage({state,compact:isCompactCache(storageKey)});
  }catch{fallback();}
}
let legacy=JSON.parse(store.getItem('bazar-organise-v1')||'null');
const client=window.supabase.createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'bazar-cloud-auth-v1'}});
const dialog=document.getElementById('dialog');
async function login(){
  const {data:{session}}=await client.auth.getSession();if(session)return session;
  dialog.innerHTML='<h2>Connexion familiale</h2><form id="familyLogin"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><p role="status"></p><button type="submit">Se connecter</button></form>';
  dialog.showModal();
  return new Promise(resolve=>{dialog.querySelector('form').onsubmit=async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector('button');button.disabled=true;
    const password=form.elements.password.value;form.elements.password.value='';
    const {data,error}=await client.auth.signInWithPassword({email:form.elements.email.value.trim(),password});
    if(error){form.querySelector('[role=status]').textContent='Connexion refusée ou indisponible. Vos données restent conservées.';button.disabled=false;return;}
    dialog.close();resolve(data.session);
  };});
}
// Interrupted quota migrations are recoverable from a separate browser database.
function migrationBackups(){
  const connection=new Promise((resolve,reject)=>{
    const request=indexedDB.open('bazar-cache-migration',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('backups',{keyPath:'oldKey'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(Error('Sauvegarde temporaire indisponible.'));
  });
  async function run(mode,action){
    const db=await connection;
    return new Promise((resolve,reject)=>{
      const transaction=db.transaction('backups',mode);
      const request=action(transaction.objectStore('backups'));
      transaction.oncomplete=()=>resolve(request.result);
      transaction.onabort=transaction.onerror=()=>reject(transaction.error||request.error);
    });
  }
  return {
    list:()=>run('readonly',store=>store.getAll()),
    put:backup=>run('readwrite',store=>store.put(backup)),
    remove:key=>run('readwrite',store=>store.delete(key)),
  };
}
let migrationRecovery;
async function recoverFamilyCache(backup){
  const {oldKey,newKey,raw,journals}=backup;
  const marker='bazar-cache-migration:'+newKey;
  // A new cache without a marker already completed all writes before interruption.
  if(native.get.call(localStorage,newKey)&&!native.get.call(localStorage,marker)){
    await migrationRecovery.remove(oldKey).catch(()=>{});
    return newKey;
  }
  const current=native.get.call(localStorage,oldKey);
  if(current!==null&&current!==raw)return oldKey;
  try{
    native.remove.call(localStorage,oldKey);
    native.set.call(localStorage,marker,oldKey);
    store.setItem(newKey,decodeCache(raw));
    await store.flush(newKey);
    for(const [prefix,value] of journals){
      if(value!==null)native.set.call(localStorage,prefix+newKey,value);
    }
    native.remove.call(localStorage,marker);
  }catch{
    for(const key of [newKey,...journals.map(([prefix])=>prefix+newKey),marker]){
      try{native.remove.call(localStorage,key);}catch{}
    }
    try{native.set.call(localStorage,oldKey,raw);}catch{
      throw Error('La copie locale est conservée dans la sauvegarde de migration. Réessaie la connexion.');
    }
    return oldKey;
  }
  for(const [prefix] of journals){
    try{native.remove.call(localStorage,prefix+oldKey);}catch{}
  }
  await migrationRecovery.remove(oldKey).catch(()=>{});
  return newKey;
}
async function migrateFamilyCache(oldKey,newPrefix){
  const original=store.getItem(oldKey);
  if(!original)return oldKey;
  const newKey=newPrefix+crypto.randomUUID();
  if(!await reserveCache(newKey))return oldKey;
  const journals=['bazar-cart-journal:','bazar-course-selection:','bazar-display:'];
  const marker='bazar-cache-migration:'+newKey;
  try{
    native.set.call(localStorage,marker,oldKey);
    store.setItem(newKey,original);
    await store.flush(newKey);
    for(const prefix of journals){
      const value=native.get.call(localStorage,prefix+oldKey);
      if(value!==null)native.set.call(localStorage,prefix+newKey,value);
    }
    native.remove.call(localStorage,marker);
  }catch(error){
    for(const key of [newKey,...journals.map(prefix=>prefix+newKey),marker]){
      try{native.remove.call(localStorage,key);}catch{}
    }
    if(error.name!=='QuotaExceededError'||typeof indexedDB==='undefined')return oldKey;
    const raw=native.get.call(localStorage,oldKey);
    if(raw===null)return oldKey;
    const backup={oldKey,newKey,raw,journals:journals.map(prefix=>[prefix,native.get.call(localStorage,prefix+oldKey)])};
    try{
      migrationRecovery??=migrationBackups();
      await migrationRecovery.put(backup);
    }catch{return oldKey;}
    return recoverFamilyCache(backup);
  }
  for(const key of [oldKey,...journals.map(prefix=>prefix+oldKey)]){
    try{native.remove.call(localStorage,key);}catch{}
  }
  return newKey;
}
function reserveCache(name){
  return new Promise(resolve=>{
    navigator.locks.request(name,{ifAvailable:true},async lock=>{
      resolve(!!lock);
      if(lock)await new Promise(release=>addEventListener('pagehide',release,{once:true}));
    }).catch(()=>resolve(false));
  });
}
async function acquireCache(household){
  if(!navigator.locks)throw Error('Ce navigateur ne fournit pas le verrouillage nécessaire aux onglets. Utiliser une version récente de Firefox.');
  const compact='bazar-cloud-cache-v2:'+household+':',legacy='bazar-cloud-cache:'+household+':';
  if(typeof indexedDB!=='undefined'){
    let backups=[];
    try{migrationRecovery??=migrationBackups();backups=await migrationRecovery.list();}catch{}
    for(const backup of backups){
      if(!backup.oldKey.startsWith(legacy)||!backup.newKey.startsWith(compact))continue;
      if(!await reserveCache(backup.oldKey)||!await reserveCache(backup.newKey))continue;
      const selected=await recoverFamilyCache(backup);
      sessionStorage.setItem(compact+'tab',selected);
      return selected;
    }
  }
  const keys=[...new Set([...Object.keys(localStorage),...(cacheOverflow?.keys()||[])])],journal='bazar-course-selection:';
  const candidates=[compact,legacy].flatMap(prefix=>[
    ...keys.filter(k=>k.startsWith(prefix)),
    ...keys.filter(k=>k.startsWith(journal+prefix)).map(k=>k.slice(journal.length))
  ]);
  const previous=sessionStorage.getItem(compact+'tab')||sessionStorage.getItem(legacy+'tab');
  if(previous)candidates.unshift(previous);
  candidates.push(compact+crypto.randomUUID());
  for(const name of new Set(candidates)){
    if(native.get.call(localStorage,'bazar-cache-migration:'+name)||!await reserveCache(name))continue;
    const selected=isLegacyCache(name)&&!cacheOverflow?.get(name)?await migrateFamilyCache(name,compact):name;
    sessionStorage.setItem(compact+'tab',selected);
    return selected;
  }
  throw Error('Impossible de réserver le cache local.');
}
function recoveryCopies(household,active,activeKey){
  const prefix=household+':',copies=[];
  function collect(engine){
    for(const draft of engine.state?.drafts||[]){
      if(draft.reason==='pre-cloud-local-data'||draft.reason==='sync-conflict-archive')copies.push(draft);
    }
    if(engine.state?.conflicts?.length){
      copies.push({time:null,reason:'sync-conflict-archive',data:engine.view()});
    }
  }
  collect(active);
  for(const name of new Set([...Object.keys(localStorage),...(cacheOverflow?.keys()||[])])){
    if(name===activeKey||!['bazar-cloud-cache:','bazar-cloud-cache-v2:'].some(root=>name.startsWith(root+prefix)))continue;
    try{collect(new CloudEngine({storage:store,storageKey:name,remote:null}));}
    catch{} // An unreadable older cache must not prevent opening the other copies.
  }
  return copies.sort((a,b)=>(b.time||'').localeCompare(a.time||''));
}

function patch(target,source){
  if(Array.isArray(target)&&Array.isArray(source)){
    const byId=new Map(target.filter(x=>x&&typeof x==='object'&&x.id).map(x=>[x.id,x]));
    target.splice(0,target.length,...source.map(x=>{const old=x?.id&&byId.get(x.id);if(old){patch(old,x);return old;}return structuredClone(x);}));return;
  }
  for(const k of Object.keys(target))if(!Object.hasOwn(source,k))delete target[k];
  for(const [k,v]of Object.entries(source)){
    if(v&&typeof v==='object'&&target[k]&&typeof target[k]==='object'&&Array.isArray(v)===Array.isArray(target[k]))patch(target[k],v);
    else target[k]=structuredClone(v);
  }
}
try{
  const session=await login();
  if(!legacy&&['127.0.0.1','localhost'].includes(location.hostname)){
    try{legacy=await fetch('cloud/device-preferences.json').then(r=>r.ok?r.json():null);}catch{}
  }
  let household,error;
  if(window.__BAZAR_CLOUD_TEST__)household={id:window.__BAZAR_CLOUD_TEST__.household};
  else{
    const result=await client.schema('bazar').from('households').select('id,name').limit(2);
    if(!result.error&&result.data.length===1)household=result.data[0];else error=result.error;
    const last=JSON.parse(store.getItem('bazar-cloud-last-account')||'null');
    if(!household&&last?.user===session.user.id)household={id:last.household};
  }
  if(!household)throw Error('Foyer inaccessible. Aucune bibliothèque de démonstration ne sera créée.');
  store.setItem('bazar-cloud-last-account',JSON.stringify({user:session.user.id,household:household.id}));
  // Activation candidate: only the validated family UUID may write.
  // The served preparation copy remains locked; this file is not installed.
  const backend=window.__BAZAR_CLOUD_TEST__?.backend||createBackend(client,household.id,{writes:household.id==='b7322f6b-7918-4e65-996f-ee041d9942ef'});
  try{
    cacheOverflow=await openCacheOverflow({
      getItem:key=>native.get.call(localStorage,key),
      removeItem:key=>native.remove.call(localStorage,key),
    },()=>window.refreshUnsavedNotice?.());
  }catch{} // localStorage remains the default when the secondary store is unavailable.
  const storageKey=await acquireCache(household.id);
  let uiSnapshot,loaded=false,applyScheduled=false;
  const engine=new CloudEngine({storage:store,storageKey,displayStorage:store,remote:backend,notify:()=>{
    if(loaded&&!applyScheduled){applyScheduled=true;queueMicrotask(()=>{applyScheduled=false;window.BazarCloud.tryApply?.();});}
  }});
  // Recover a proven old carry-over conflict before the page or network sync starts.
  // Normal synchronization will still check the latest shared revision before sending.
  try{engine.retrySavedCarryOver();}catch{} // Keep the existing durable state when saving fails.
  if(engine.state?.rows?.length)backend.seed?.(engine.state.rows);
  const useLocal=hasLibrary(engine.state?.rows);
  let rows;
  if(!useLocal){
    try{rows=await backend.read();}catch(e){if(!engine.state)throw e;}
    if(rows&&!hasLibrary(rows))throw Error('Ce compte ne contient pas la bibliothèque familiale. Le compte de test doit être utilisé uniquement dans la page d’essais séparée.');
  }
  if(!engine.state){
    const deferDownloadCache=mobile&&!legacy&&typeof Worker==='function';
    engine.initialize(rows,legacy||{},prepareVisualState,{deferDownloadCache});
    if(deferDownloadCache)cacheFirstDownload(engine,storageKey);
  }
  // Recover selections written by the withdrawn cart journal, once per cache.
  const oldCartJournal='bazar-cart-journal:'+storageKey;
  const pendingSelections=JSON.parse(native.get.call(localStorage,oldCartJournal)||'[]');
  const selectionKeys=['shoppingCaddie','shoppingExcluded','shoppingStockReceipts'];
  for(const entry of pendingSelections){
    const current=engine.view();
    if(selectionKeys.every(key=>JSON.stringify(current[key])===JSON.stringify(entry.after[key])))continue;
    const before={...current},after={...current};
    for(const key of selectionKeys){delete before[key];delete after[key];if(Object.hasOwn(entry.before,key))before[key]=entry.before[key];if(Object.hasOwn(entry.after,key))after[key]=entry.after[key];}
    engine.edit(before,after,{page:'Courses'});
  }
  if(pendingSelections.length)native.remove.call(localStorage,oldCartJournal);
  const courseJournalKey=key=>'bazar-course-selection:'+key;
  const readCourseJournal=key=>JSON.parse(native.get.call(localStorage,courseJournalKey(key))||'{}');
  const recoverCourseJournal=(target,key,journal=readCourseJournal(key))=>{
    if(!Object.keys(journal).length)return;
    recoverCourseSelections(target,journal);
    native.remove.call(localStorage,courseJournalKey(key));
  };
  recoverCourseJournal(engine,storageKey);
  if(rows&&!engine.state.attempt)engine.receive(rows);
  if(engine.state.startupDivergence){
    // Initialization already stored the previous local copy in drafts.
    // The shared data can open immediately even if updating this marker fails.
    try{engine.persist({...engine.state,startupDivergence:false});}catch{}
  }
  const visualState=prepareVisualState(engine.state);
  if(visualState!==engine.state)engine.persist(visualState);
  const stockLocationKey='bazar-cloud-stock-location:'+household.id;
  const viewKey=key=>'bazar-cloud-view:'+household.id+':'+key;
  const viewValidators={
    shoppingWeekOffset:value=>Number.isInteger(value)&&Math.abs(value)<=5200,
    selectedCalendarMonth:value=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value)
  };
  for(const [key,valid] of Object.entries(viewValidators)){
    try{
      const saved=JSON.parse(native.get.call(localStorage,viewKey(key))||'null');
      if(valid(saved))engine.state.local[key]=saved;
    }catch{} // An unreadable view preference cannot prevent the app from opening.
  }
  const savedStockLocation=native.get.call(localStorage,stockLocationKey);
  if(savedStockLocation){
    const preferences=engine.state.local.visualPreferences??={};
    ((preferences.stockRoomTables??={}).view??={}).locationId=savedStockLocation;
  }
  const notebookLayoutKey='bazar-cloud-notebook-layout:'+household.id;
  try{const saved=native.get.call(localStorage,notebookLayoutKey);if(saved){const layout=JSON.parse(saved);if(layout&&typeof layout==='object'&&!Array.isArray(layout))engine.state.local.notebookLayout=layout;}}catch{} // Keep the existing layout if this optional preference is unreadable.
  const recipeMenuKey='bazar-cloud-recipe-menu:'+household.id;
  const recipeMenuFields=['recipeIngredientBarVersion','quickRecipeFilters','sideQuickRecipeFilters','recipeToolbarGroup'];
  const recipeMenuPatch=prefs=>Object.fromEntries(recipeMenuFields.filter(key=>Object.hasOwn(prefs,key)).map(key=>[key,structuredClone(prefs[key])]));
  if(engine.state.local.visualPreferences?.recipeIngredientBarVersion!==1){
    try{
      const saved=JSON.parse(native.get.call(localStorage,recipeMenuKey)||'null');
      if(saved?.recipeIngredientBarVersion===1)Object.assign(engine.state.local.visualPreferences??={},recipeMenuPatch(saved));
    }catch{} // Reapply this local migration when its copy is unavailable.
  }
  uiSnapshot=engine.view();
  let scannedMedia,mediaRefreshRequest,mediaFailure,courseJournal={},courseJournalTimer,storageRetryAt=0,localWriteFailed=false;
  function flushCourseJournal(){
    if(!Object.keys(courseJournal).length)return true;
    try{
      recoverCourseJournal(engine,storageKey,courseJournal);
      for(const [week,entry]of Object.entries(courseJournal))applyCourseWeekSelection(uiSnapshot,week,entry.after);
      courseJournal={};
      window.refreshMobileCartUndo?.();
      return true;
    }catch(error){
      bridge.lastError=error.message;
      if(error.name==='QuotaExceededError')storageRetryAt=Date.now()+30000;
      return false;
    }
  }
  function queueCourseJournal(){
    clearTimeout(courseJournalTimer);
    courseJournalTimer=setTimeout(()=>{
      if(bridge.interactingWithCourses?.()){queueCourseJournal();return;}
      const flush=()=>{
        if(bridge.interactingWithCourses?.()){queueCourseJournal();return;}
        if(flushCourseJournal())bridge.sync();
      };
      if(typeof requestIdleCallback==='function')requestIdleCallback(flush,{timeout:1000});
      else flush();
    },350);
  }
  function saveCourseWeekChange(week,change){
    const before=courseWeekSelection(bridge.dataReference,week),draft={};
    applyCourseWeekSelection(draft,week,before);
    change(draft);
    const after=courseWeekSelection(draft,week);
    const next={...courseJournal,[week]:{before:courseJournal[week]?.before||before,after}};
    try{native.set.call(localStorage,courseJournalKey(storageKey),JSON.stringify(next));}
    catch(error){bridge.lastError=error.message;return false;}
    courseJournal=next;
    applyCourseWeekSelection(bridge.dataReference,week,after);
    queueCourseJournal();
    return true;
  }
  let syncPhase='démarrage';
  const bridge=window.BazarCloud={engine,client,backend,household:household.id,patch,unattendedSync,
    recoveryCopies:()=>recoveryCopies(household.id,engine,storageKey),
    readSyncDiagnostics:()=> (window.__BAZAR_CLOUD_TEST__?.backend||createBackend(client,household.id)).read(),
    syncDiagnostics:()=>({
      phase:syncPhase,online:navigator.onLine,status:bridge.status,remoteReady:bridge.remoteReady,
      authenticationRequired:!!bridge.authRequired,inProgress:!!bridge.syncing,
      localWriteFailed,temporaryStoragePending:!!cacheOverflow?.isPending(storageKey),
      retryAt:storageRetryAt>Date.now()?new Date(storageRetryAt).toISOString():null,
      legacyDivergence:!!engine.state.startupDivergence,
      conflictsMuted:!!bridge.conflictMuted,confirmedRows:engine.state.rows.length
    }),
    initialData:uiSnapshot,booting:mobile,maintenanceReady:false,remoteReady:false,view:()=>engine.view(),uiSnapshot:()=>structuredClone(uiSnapshot),
    applied:value=>{uiSnapshot=structuredClone(value);},
    hasCourseSelection:()=>Object.keys(courseJournal).length>0,
    hasUnsavedView:()=>localWriteFailed&&bridge.dataReference&&!equal(bridge.dataReference,uiSnapshot),
    hasUnsavedLocal:()=>bridge.hasUnsavedView()||!!cacheOverflow?.isPending(storageKey),
    flushCourseJournal,
    withStockCount:(id,change)=>{
      const prior=bridge.stockCountId;bridge.stockCountId=id;
      try{return change();}finally{bridge.stockCountId=prior;}
    },
    saveCourseSelection:(week,item,checked)=>saveCourseWeekChange(week,draft=>
      window.BazarCoursesList.setChecked(draft,week,item,checked)),
    saveCourseStockExclusion:(week,item)=>saveCourseWeekChange(week,draft=>{
      window.BazarCoursesList.exclude(draft,week,item);
      draft.shoppingExcluded[week][item.identity].reason='stock';
    }),
    saveViewPreference:(key,value)=>{
      if(!Object.hasOwn(viewValidators,key)||!viewValidators[key](value))return false;
      try{native.set.call(localStorage,viewKey(key),JSON.stringify(value));}catch{return false;}
      engine.state.local[key]=value;
      uiSnapshot[key]=value;
      return true;
    },
    // A Stock location is a device preference, not a household data edit.
    saveStockLocation:locationId=>{
      if(typeof locationId!=='string'||!locationId)throw Error('Lieu du Stock invalide.');
      // Persist only this tiny device preference; never serialize the household here.
      native.set.call(localStorage,stockLocationKey,locationId);
      const preferences=engine.state.local.visualPreferences??={};
      ((preferences.stockRoomTables??={}).view??={}).locationId=locationId;
      ((uiSnapshot.visualPreferences??={}).stockRoomTables??={}).view??={};
      uiSnapshot.visualPreferences.stockRoomTables.view.locationId=locationId;
      return true;
    },
    saveInitialNotebookLayout:layout=>{
      const copy=structuredClone(layout);
      native.set.call(localStorage,notebookLayoutKey,JSON.stringify(copy));
      engine.state.local.notebookLayout=copy;uiSnapshot.notebookLayout=structuredClone(copy);
      return true;
    },
    saveRecipeMenuMigration:prefs=>{
      if(!mobile||prefs.recipeIngredientBarVersion!==1)return false;
      const changes=recipeMenuPatch(prefs);
      try{native.set.call(localStorage,recipeMenuKey,JSON.stringify(changes));}catch{return false;}
      Object.assign(engine.state.local.visualPreferences??={},changes);
      Object.assign(uiSnapshot.visualPreferences??={},structuredClone(changes));
      return true;
    },
    status:'local',
    sameData:equal,
    reconnect:login,
    importRecipeByLink:async url=>(await recipeImport()).importRecipeByLink(client,url),
    async sync({retryStorage=false}={}){
      if(bridge.hasUnsavedView()){
        if(!retryStorage||!save()){syncPhase='enregistrement local bloqué';return;}
      }
      if(!retryStorage&&Date.now()<storageRetryAt)return;
      if(bridge.interactingWithCourses?.()){clearTimeout(courseSyncTimer);courseSyncTimer=setTimeout(()=>bridge.sync(),1250);return;}
      if(bridge.syncing){bridge.syncAgain=true;return bridge.syncing;}
      if(!flushCourseJournal())return;
      bridge.syncing=(async()=>{
      try{
        syncPhase='enregistrement local';
        await store.flush(storageKey);
        syncPhase='connexion au foyer';
        const auth=await client.auth.getSession();
        if(!auth.data.session){bridge.authRequired=true;bridge.status='pending';bridge.tryApply?.();return;}
        bridge.authRequired=false;
        // Only newly referenced images are sent; migrated images are resolved,
        // never reimported. If offline, the original bytes/reference remain queued.
        syncPhase='préparation des photos';
        const snapshot=engine.state.want;
        const images=snapshot===scannedMedia?[]:pendingMedia(engine.view(),engine.state.rows,media.sources,backend.isRecipePhotoUrl);
        const sameImages=images.length===mediaFailure?.images.length&&images.every((image,index)=>{
          const previous=mediaFailure.images[index];
          return image.value===previous.value&&image.recipeId===previous.recipeId&&equal(image.path,previous.path);
        });
        let imageError=sameImages&&Date.now()<mediaFailure.retryAt?mediaFailure.error:null;
        if(!imageError){
          try{
            for(const image of images){
              if(!/^(data:image\/|https?:|assets\/)/.test(image.value)||image.value.startsWith('data:image/svg'))continue;
              let blob;
              try{blob=await fetch(image.value).then(r=>{if(!r.ok)throw Error();return r.blob();});}
              catch(error){
                if(!/^https?:/.test(image.value))throw Error('Nouvelle image non accessible ; conservée localement.');
                if(!['127.0.0.1','localhost'].includes(location.hostname))blob=await (await recipeImport()).fetchImportedImage(client,image.value);
                else{
                  const cached=await fetch('/api/cache-recipe-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:image.value})}).then(r=>{if(!r.ok)throw Error('Photo non récupérée ; version locale conservée.');return r.json();});
                  blob=await fetch(cached.photo).then(r=>r.blob());
                }
              }
              await backend.newImage(blob,[{path:image.path,recipeId:image.recipeId,originalReference:image.value.startsWith('data:')?'inline-preserved-in-shared-data':image.value}]);
            }
            mediaFailure=null;
          }catch(error){
            imageError=error;
            mediaFailure={images,error,retryAt:Date.now()+30000};
          }
        }
        // Keep a pending photo local while letting a meal based on the
        // already shared recipe library reach the other devices.
        syncPhase=imageError?'synchronisation du planning seul':'échanges avec le foyer';
        await engine.flush({planningOnly:Boolean(imageError)});
        if(unattendedSync&&await engine.resumeSharedWithoutPrompt()&&engine.pending().length)
          await engine.flush({planningOnly:Boolean(imageError)});
        if(!imageError)scannedMedia=snapshot;
        if(!mediaRefreshRequest&&(images.length||!bridge.mediaRefresh||Date.now()-bridge.mediaRefresh>30000)){
          refreshPrivateMedia();
        }
        bridge.remoteReady=true;
        bridge.lastError=imageError?.message||null;
        bridge.status=engine.state.conflicts.length?'conflict':engine.pending().length?'pending':'synced';
        syncPhase=imageError?'photos en attente':'terminé';
      }catch(e){
        bridge.status='pending';bridge.lastError=e.message;
        if(e.name==='QuotaExceededError'||e.bazarRecoveryWrite)storageRetryAt=Date.now()+30000;
      }
      bridge.tryApply?.();
      })();
      try{await bridge.syncing;}finally{bridge.syncing=null;if(bridge.syncAgain){bridge.syncAgain=false;queueMicrotask(()=>bridge.sync());}}
    },
  };
  let courseSyncTimer;
  const routed=new Set(['bazar-organise-v1','bazar-courses-undo','bazar-stock-last-undo-v1','bazar-organise-before-inventory-1','bazar-organise-before-packs-2']);
  const namespace=k=>'bazar-cloud-local:'+household.id+':'+k;
  Storage.prototype.getItem=function(k){
    if(this===localStorage&&k===removalSnapshotKey)return decodeCache(native.get.call(this,k));
    if(this!==localStorage||!routed.has(k))return native.get.call(this,k);
    if(k==='bazar-organise-v1')return JSON.stringify(uiSnapshot);
    return native.get.call(this,namespace(k));
  };
  function mirrorViewPreference(key,value){
    // The durable family cache already contains these values.
    try{
      if(value===null)native.remove.call(localStorage,key);
      else if(native.get.call(localStorage,key)!==value)native.set.call(localStorage,key,value);
    }catch(error){
      bridge.lastError=error.message;
      // A stale device preference must not override the durable value on reload.
      try{native.remove.call(localStorage,key);}catch{}
    }
  }
  Storage.prototype.setItem=function(k,value){
    if(this!==localStorage||!routed.has(k))return native.set.call(this,k,value);
    if(k==='bazar-organise-v1'){
      if(!flushCourseJournal()){
        localWriteFailed=true;
        throw Error('La sélection du caddie reste sauvegardée sur cet appareil.');
      }
      const next=JSON.parse(value);
      let changed,fastStockIndex=-1;
      try{
        const id=bridge.stockCountId,items=next.inventory?.items;
        const index=id?items?.findIndex(row=>row.id===id):-1;
        const before=index>=0?uiSnapshot.inventory?.items?.[index]:null;
        let fast=false;
        if(!bridge.restoring&&before&&before.id===id){
          const comparison=[...items];comparison[index]=before;
          // Fall back to the full transaction when Restock generated other changes
          // or when the edit also touched another part of the family data.
          if(JSON.stringify({...next,inventory:{...next.inventory,items:comparison}})===JSON.stringify(uiSnapshot)){
            fast=engine.editStockCount(before,items[index]);
          }
        }
        if(fast)fastStockIndex=index;
        const page=bridge.currentPage?.(),checkpoint=!!bridge.restoring;
        const stockEdit=!fast&&!checkpoint&&page==='Réserves'?engine.editStockFields(uiSnapshot,next):null;
        changed=fast?true:stockEdit??engine.edit(uiSnapshot,next,{page,checkpoint});
      }
      catch(error){if(!error.bazarDisplayOnly)localWriteFailed=true;throw error;}
      localWriteFailed=false;
      if(fastStockIndex>=0)uiSnapshot.inventory.items[fastStockIndex]=structuredClone(next.inventory.items[fastStockIndex]);
      else uiSnapshot=structuredClone(next);
      const location=next.visualPreferences?.stockRoomTables?.view?.locationId;
      mirrorViewPreference(stockLocationKey,typeof location==='string'&&location?location:null);
      mirrorViewPreference(notebookLayoutKey,next.notebookLayout?JSON.stringify(next.notebookLayout):null);
      if(loaded&&changed!==false){
        storageRetryAt=0;
        const currentPage=bridge.currentPage?.();
        if(currentPage==='Réserves'||phoneAppearanceLocked&&currentPage==='Courses'){
          clearTimeout(courseSyncTimer);
          courseSyncTimer=setTimeout(()=>bridge.sync(),350);
        }else queueMicrotask(()=>bridge.sync());
      }
      return;
    }
    return native.set.call(this,namespace(k),value);
  };
  Storage.prototype.removeItem=function(k){
    if(this===localStorage&&routed.has(k)){
      if(k==='bazar-organise-v1')throw Error('La base locale protégée ne peut pas être supprimée.');
      return native.remove.call(this,namespace(k));
    }
    return native.remove.call(this,k);
  };
  const media=new PrivateMedia(backend,()=>engine.view(),store,'bazar-cloud-media-map:'+household.id);bridge.media=media;
  media.start();
  function refreshPrivateMedia(){
    bridge.mediaRefresh=Date.now();
    mediaRefreshRequest=media.initialize().catch(()=>{}).finally(()=>{mediaRefreshRequest=null;});
  }
  refreshPrivateMedia();
  window.BAZAR_HAD_LOCAL_DATA=true;
  if(deferredCatalogue){
    let catalogueLoad;
    const load=()=>catalogueLoad??=install(deferredCatalogue).catch(error=>{catalogueLoad=null;throw error;});
    const catalogueStub={};
    const helper=method=>(...args)=>{
      const current=bridge.currentPage?.();
      if(method==='render'){
        const main=document.getElementById('main');
        main.replaceChildren();main.setAttribute('aria-busy','true');
      }
      return load().then(()=>{
        const catalogue=window.BazarCataloguePage;
        if(catalogue===catalogueStub){catalogueLoad=null;throw Error('Catalogue indisponible. Réessaie dans un instant.');}
        if(current===bridge.currentPage?.())catalogue[method](...args);
      }).catch(error=>toast(error.message)).finally(()=>{
        if(method==='render')document.getElementById('main').removeAttribute('aria-busy');
      });
    };
    window.BazarCataloguePage=Object.assign(catalogueStub,{render:helper('render'),edit:helper('edit'),confirmDelete:helper('confirmDelete')});
  }
  // Ordered classic scripts can download together without changing execution order.
  await Promise.all(criticalScripts.map(install));
  if(mobile){
    bridge.booting=false;
    page='Courses';
    render();
  }
  loaded=true;
  document.dispatchEvent(new Event('bazar:ready'));
  addEventListener('online',()=>bridge.sync());
  addEventListener('focus',()=>bridge.sync());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)bridge.sync();});
  setInterval(()=>{if(!document.hidden)bridge.sync();},8000);
  // Closed tabs keep their own durable queue. Drain only caches whose lifetime
  // lock is no longer held; never take over a live tab's edits.
  const checkedDormantCaches=new Map();
  setInterval(async()=>{
    const suffix=household.id+':';
    const cacheNames=new Set([...Object.keys(localStorage),...(cacheOverflow?.keys()||[])]);
    for(const name of [...cacheNames].filter(k=>k!==storageKey&&(k.startsWith('bazar-cloud-cache:'+suffix)||k.startsWith('bazar-cloud-cache-v2:'+suffix)))){
      await navigator.locks.request(name,{ifAvailable:true},async lock=>{
        if(!lock)return;
        const marker='bazar-cache-migration:'+name,source=native.get.call(localStorage,marker);
        if(source){
          // An unfinished copy was never activated. The original remains recoverable.
          if(native.get.call(localStorage,source)!==null){
            for(const key of [name,'bazar-cart-journal:'+name,'bazar-course-selection:'+name,'bazar-display:'+name,marker]){
              try{native.remove.call(localStorage,key);}catch{}
            }
          }
          return;
        }
        const raw=native.get.call(localStorage,name)??cacheOverflow?.get(name);
        let journal;
        try{journal=readCourseJournal(name);}catch{return;}
        if(raw===checkedDormantCaches.get(name)&&!Object.keys(journal).length)return;
        const other=new CloudEngine({storage:store,storageKey:name,remote:backend});
        if(!other.state)return;
        try{recoverCourseJournal(other,name,journal);}catch{return;}
        if(!other.pending().length&&!other.state.attempt&&!other.state.conflicts.length){
          try{
            const previous=native.get.call(localStorage,name),rawState=JSON.stringify(other.state);
            const packed=isCompactCache(name)?encodeFamilyCache(rawState):encodeCache(rawState);
            if(previous&&packed.length<previous.length)native.set.call(localStorage,name,packed);
            checkedDormantCaches.set(name,native.get.call(localStorage,name)??cacheOverflow?.get(name));
          }catch{} // Keep the older copy intact when compaction is unavailable.
          return;
        }
        try{
          await other.flush();
          if(unattendedSync){
            if(await other.resumeSharedWithoutPrompt()){
              if(other.pending().length)await other.flush();
              bridge.sync();
            }
          }else if(other.state.conflicts.length)bridge.externalConflict?.(other);
        }catch{}
      });
    }
  },15000);
  if(!window.__BAZAR_CLOUD_TEST__)client.channel('family-'+household.id)
    .on('postgres_changes',{event:'*',schema:'bazar',table:'family_records',filter:'household_id=eq.'+household.id},()=>bridge.sync())
    .on('postgres_changes',{event:'*',schema:'bazar',table:'media_files',filter:'household_id=eq.'+household.id},()=>{bridge.mediaRefresh=0;bridge.sync();}).subscribe();
  if(mobile||useLocal)requestAnimationFrame(()=>setTimeout(()=>bridge.sync(),0));
  else bridge.sync();
}catch(error){
  dialog.innerHTML='<h2>Connexion familiale indisponible</h2><p></p><button type="button">Réessayer</button>';
  dialog.querySelector('p').textContent=error.message;
  dialog.querySelector('button').onclick=()=>location.reload();if(!dialog.open)dialog.showModal();
}
