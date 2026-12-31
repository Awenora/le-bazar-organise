import {flatten,inflate,merge,changes,equal,LOCAL_KEYS} from './records.mjs?v=synchronisation-comparaison-1';
import {carryOverBatch,mergeRemote} from "./synchronised-purchases.mjs?v=sync-batches";
const clone=v=>structuredClone(v), key=p=>JSON.stringify(p);
const cells=rows=>new Map(rows.filter(r=>!r.deleted).map(r=>[key(r.path),clone(r.payload)]));
const array=map=>[...map];
const map=list=>new Map(list);
const finalizesPurchase=change=>{const path=JSON.parse(change.key);return path[0]==='shoppingStockReceipts'&&path.at(-1)==='finalized'&&change.value?.value===true;};
const syncBatchLimit=120;
const cartFields=['shoppingCaddie','shoppingExcluded','shoppingStockReceipts'];
const cartCell=key=>cartFields.some(field=>key.startsWith('["'+field+'"'));
const stockEditFields=new Set(['inventory','familyShopping','manualShopping','shops','productFamilies',
  'shoppingQuantities','shoppingBuyQuantities','shoppingCaddie','shoppingExcluded','shoppingHidden','automaticRestock']);
function courseAction(diff,base,layoutBefore,layoutAfter){
  return {page:'Courses',changes:diff.map(c=>({...c,before:base.get(c.key),hadBefore:base.has(c.key)})),
    layoutBefore:clone(layoutBefore||{}),layoutAfter:clone(layoutAfter||{})};
}
export class CloudEngine {
  constructor({storage,storageKey,displayStorage,remote,notify=()=>{}}){
    this.storage=storage;this.storageKey=storageKey;this.remote=remote;this.notify=notify;this.busy=false;
    const raw=storage.getItem(storageKey);this.state=raw?JSON.parse(raw):null;
    this.hasDurableState=!!raw;
    this.displayStorage=displayStorage;
    this.displayKey='bazar-display:'+storageKey;
    if(this.state&&displayStorage){
      try{
        const saved=JSON.parse(displayStorage.getItem(this.displayKey)||'null');
        if(saved?.local&&saved.epoch===(this.state.displayEpoch??null))this.state.local=saved.local;
      }catch{} // The family cache still contains a fallback copy of preferences.
    }
  }
  persist(next,stock=false){
    const changedDisplay=this.displayStorage&&this.state&&next.local!==this.state.local&&!equal(next.local,this.state.local);
    const durable=changedDisplay?{...next,displayEpoch:crypto.randomUUID()}:next;
    if(!stock||!this.storage.writeStockState?.(this.storageKey,durable))this.storage.setItem(this.storageKey,JSON.stringify(durable));
    this.state=durable;
    this.hasDurableState=true;
  }
  persistDisplay(local){
    if(equal(local,this.state.local))return;
    if(!this.displayStorage||!this.hasDurableState){
      this.persist({...this.state,local});
      return;
    }
    this.displayStorage.setItem(this.displayKey,JSON.stringify({epoch:this.state.displayEpoch??null,local}));
    this.state={...this.state,local};
  }
  initialize(rows,legacy={},prepare=state=>state,{deferDownloadCache=false}={}){
    if(this.state)return;
    if(!rows.length)throw Error('Bibliothèque familiale absente : aucun amorçage automatique autorisé.');
    const local={};for(const k of LOCAL_KEYS)if(Object.hasOwn(legacy,k))local[k]=clone(legacy[k]);
    if(legacy.inventory?.layout)local.inventory={layout:clone(legacy.inventory.layout)};
    const comparable=m=>[...m].sort(([a],[b])=>a<b?-1:a>b?1:0);
    const divergent=Array.isArray(legacy.recipes)&&!equal(comparable(flatten(legacy)),comparable(cells(rows)));
    const next=prepare({version:1,rows:clone(rows),want:array(cells(rows)),local,attempt:null,conflicts:[],incoming:null,
      startupDivergence:divergent,drafts:divergent?[{time:new Date().toISOString(),data:clone(legacy),reason:'pre-cloud-local-data'}]:[]});
    // Only a new server copy can be cached later. Every local edit still persists before returning.
    if(deferDownloadCache&&!Object.keys(legacy).length)this.state=next;
    else this.persist(next);
  }
  shared(view,scope){
    const value=clone(view),base=inflate(cells(scope?this.state.rows.filter(row=>scope.has(row.path[0])):this.state.rows));
    // Display coordinates belong to the device even though historical defaults
    // were embedded in imported table descriptors. Preserve those server defaults.
    const tables=base.familyShopping?.stockRooms?.tables||[];
    for(const t of value.familyShopping?.stockRooms?.tables||[]){
      const b=tables.find(x=>x.id===t.id);t.column=b?.column??0;t.order=b?.order??0;
    }
    for(const field of ['revision','sequence','updatedAt'])if(value.budget&&base.budget&&Object.hasOwn(base.budget,field))value.budget[field]=base.budget[field];
    return flatten(value);
  }
  view(){
    const value=inflate(map(this.state.want),this.state.local);
    for(const t of value.familyShopping?.stockRooms?.tables||[])Object.assign(t,this.state.local.tablePositions?.[t.id]||{});
    if(value.budget){
      const entries=[...Object.values(value.budget.entries||{}),...Object.values(value.budget.series||{})];
      value.budget.sequence=Math.max(value.budget.sequence||0,...entries.map(x=>x.recordedOrder||0));
    }
    return value;
  }
  localForEdit(nextView){
    const local={...this.state.local};
    for(const k of LOCAL_KEYS){if(Object.hasOwn(nextView,k))local[k]=clone(nextView[k]);else delete local[k];}
    if(nextView.inventory?.layout)local.inventory={layout:clone(nextView.inventory.layout)};
    local.tablePositions=Object.fromEntries((nextView.familyShopping?.stockRooms?.tables||[]).map(t=>[t.id,{column:t.column,order:t.order}]));
    return local;
  }
  edit(before,nextView,context={}){
    const local=this.localForEdit(nextView);
    const proposed=this.shared(nextView),base=this.shared(before),diff=changes(base,proposed);
    if(this.displayStorage&&!diff.length&&!context.checkpoint){
      try{this.persistDisplay(local);}
      catch(error){error.bazarDisplayOnly=true;throw error;}
      return false;
    }
    const next=clone(this.state),current=map(next.want);
    const combined=merge(base,proposed,current);
    if(combined.conflicts.length){
      next.drafts.push({time:new Date().toISOString(),data:clone(nextView)});
      next.conflicts=combined.conflicts;next.conflictOrigin='local';next.want=array(proposed);
      next.incoming=clone(next.rows);next.conflictBase=array(base);
    }else next.want=array(combined.cells);
    if(context.page==='Courses'&&diff.length&&!diff.some(finalizesPurchase)){
      next.actions??=[];next.actions.push(courseAction(diff,base,before.coursesLayout,nextView.coursesLayout));
      next.actions=next.actions.slice(-12);
    }
    if(context.checkpoint){next.drafts.push({time:new Date().toISOString(),data:clone(before)});}
    next.local=local;this.persist(next);this.notify();
  }
  editStockCount(before,after){
    if(!before?.id||before.id!==after?.id||this.state.conflicts.length)return false;
    const path=['inventory','items','@id:'+before.id],key=JSON.stringify(path);
    const parent=this.state.want.find(([id])=>id==='["inventory","items"]')?.[1];
    if(parent?.kind!=='keyed-array')return false;
    const index=this.state.want.findIndex(([id])=>id===key);
    const current=this.state.want[index]?.[1];
    if(current?.kind!=='item'||!equal(current.value,before))return false;
    if(equal(before,after))return true;
    const want=this.state.want.slice();
    want[index]=[key,{...current,value:clone(after)}];
    this.persist({...this.state,want},true);
    return true;
  }
  editStockFields(before,after){
    if(this.state.conflicts.length)return null;
    const scope=new Set();
    for(const field of new Set([...Object.keys(before),...Object.keys(after)])){
      if(JSON.stringify(before[field])===JSON.stringify(after[field]))continue;
      if(LOCAL_KEYS.has(field))continue;
      if(!stockEditFields.has(field))return null;
      scope.add(field);
    }
    const local=this.localForEdit(after);
    const displayOnly=()=>{
      try{this.persistDisplay(local);}
      catch(error){error.bazarDisplayOnly=true;throw error;}
      return false;
    };
    if(!scope.size)return displayOnly();
    const pick=view=>Object.fromEntries([...scope].filter(field=>Object.hasOwn(view,field)).map(field=>[field,view[field]]));
    const base=this.shared(pick(before),scope),proposed=this.shared(pick(after),scope);
    const belongs=key=>scope.has(JSON.parse(key)[0]);
    const current=new Map(this.state.want.filter(([key])=>belongs(key)));
    const combined=merge(base,proposed,current);
    if(combined.conflicts.length)return null;
    const diff=changes(current,combined.cells);
    if(!diff.length)return displayOnly();
    const want=map(this.state.want);
    for(const change of diff){
      if(change.deleted)want.delete(change.key);
      else want.set(change.key,change.value);
    }
    this.persist({...this.state,want:array(want),local},true);
    return true;
  }
  courseSelection(){return inflate(new Map(this.state.want.filter(([key])=>cartCell(key))));}
  editCourseSelection(before,after){
    const base=flatten(before),proposed=flatten(after),diff=changes(base,proposed);
    if(!diff.length)return;
    const selected=new Map(this.state.want.filter(([key])=>cartCell(key)));
    const combined=merge(base,proposed,selected);
    if(this.state.conflicts.length||combined.conflicts.length||diff.some(finalizesPurchase)){
      const current=this.view();
      for(const field of cartFields)delete current[field];
      return this.edit({...current,...before},{...current,...after},{page:'Courses'});
    }
    const layout=this.state.local.coursesLayout;
    const want=map(this.state.want);
    for(const change of changes(selected,combined.cells)){
      if(change.deleted)want.delete(change.key);
      else want.set(change.key,change.value);
    }
    const actions=[...(this.state.actions||[]),courseAction(diff,base,layout,layout)].slice(-12);
    this.persist({...this.state,want:array(want),actions});
    this.notify();
  }
  undoCourses(){
    const next=clone(this.state),actions=next.actions||[],action=actions.at(-1);if(!action)return false;
    const current=map(next.want),allKeys=action.changes.map(c=>c.key);
    for(const c of action.changes){
      if(!equal(current.get(c.key),c.deleted?undefined:c.value))throw Error('Annulation suspendue : une valeur a changé ailleurs.');
      if(!c.hadBefore){const p=JSON.parse(c.key);if([...current.keys()].some(k=>{const q=JSON.parse(k);return q.length>p.length&&p.every((v,i)=>q[i]===v)&&!allKeys.includes(k);}))throw Error('Annulation suspendue : de nouveaux éléments ont été ajoutés.');}
    }
    for(const c of action.changes){if(c.hadBefore)current.set(c.key,clone(c.before));else current.delete(c.key);}
    if(equal(next.local.coursesLayout||{},action.layoutAfter))next.local.coursesLayout=clone(action.layoutBefore);
    next.want=array(current);next.actions.pop();this.persist(next);this.notify();return true;
  }
  recoverCarryOver(state,incoming){
    if(!state.conflictBase||!state.conflicts.length)return null;
    const base=map(state.conflictBase),want=map(state.want),recordedPeer=new Map(base);
    if(changes(base,want).some(finalizesPurchase))return null;
    for(const conflict of state.conflicts){
      const {key,remote}=conflict;
      if(conflict.reason||!remote||!equal(conflict.base,base.get(key))||!equal(conflict.local,want.get(key)))return null;
      recordedPeer.set(key,remote);
    }
    const proof=mergeRemote(base,want,recordedPeer);
    if(proof.conflicts.length||!state.conflicts.every(c=>proof.positionOnly?.has(c.key)))return null;
    const current=mergeRemote(base,want,incoming);
    return current.conflicts.length?null:current;
  }
  retrySavedCarryOver(){
    const state=this.state;
    if(!state?.conflicts?.length||state.attempt||!state.incoming)return false;
    const result=this.recoverCarryOver(state,cells(state.incoming));
    if(!result)return false;
    const next=clone(state);
    next.drafts.push({time:new Date().toISOString(),data:this.view(),reason:'reconciled-purchases'});
    next.rows=next.incoming;next.want=array(result.cells);next.incoming=null;next.conflicts=[];
    delete next.conflictBase;delete next.conflictOrigin;
    this.persist(next);this.notify();return true;
  }
  receive(rows){
    if(this.state.attempt)return; // Resolve a possibly committed request first.
    if(equal(this.state.rows,rows)&&!this.state.conflicts.length)return;
    const next=clone(this.state),base=cells(next.rows),incoming=cells(rows);
    const heldLocal=next.conflicts.length&&next.conflictOrigin!=='remote';
    const recoveredLocal=heldLocal&&this.recoverCarryOver(next,incoming);
    const result=recoveredLocal||mergeRemote(base,map(next.want),incoming);
    // Keep locally detected conflicts unless every recorded divergence is a
    // proven carry-over with a position-only change and the current merge is safe.
    if(heldLocal&&!recoveredLocal){
      if(equal(next.incoming,rows))return;
      next.incoming=clone(rows);
    }else if(result.conflicts.length){
      if(equal(next.incoming,rows)&&equal(next.conflicts,result.conflicts))return;
      next.conflicts=result.conflicts;next.conflictOrigin='remote';next.incoming=clone(rows);next.conflictBase=array(base);
    }else{
      if(result.recovered||recoveredLocal)next.drafts.push({time:new Date().toISOString(),data:this.view(),reason:"reconciled-purchases"});
      next.rows=clone(rows);next.want=array(result.cells);next.incoming=null;next.conflicts=[];
      delete next.conflictBase;delete next.conflictOrigin;
    }
    this.persist(next);this.notify();
  }
  conflictExport(){
    const s=this.state;
    if(!s?.incoming||!s.conflicts.length)return null;
    const base=map(s.conflictBase||array(cells(s.rows)));
    return {type:'bazar-comparaison-synchronisation',date:new Date().toISOString(),
      base:inflate(base,s.local),locale:this.view(),partagee:inflate(cells(s.incoming),s.local),
      conflits:clone(s.conflicts),revisionPartagee:s.incoming.reduce((n,r)=>Math.max(n,Number(r.revision)||0),0)};
  }
  pending(){
    const {rows,want}=this.state,past=this.pendingCache;
    if(past?.rows===rows&&past.want===want)return past.diff;
    const diff=changes(cells(rows),map(want));
    this.pendingCache={rows,want,diff};
    return diff;
  }
  checkoutConflict(){
    const state=this.state;
    if(!state?.conflicts?.length)return false;
    const relevant=state.conflicts.some(c=>['inventory','shoppingStockReceipts','shoppingCaddie','shoppingExcluded'].includes(JSON.parse(c.key)[0]));
    if(!relevant)return false;
    return changes(map(state.conflictBase||array(cells(state.rows))),map(state.want)).some(finalizesPurchase);
  }
  resolve(choice){
    const next=clone(this.state);
    if(!next.incoming||!next.conflicts.length)return;
    if(next.conflicts.some(c=>c.reason==='duplicate-purchase'))throw Error("Deux validations du même achat : les données partagées et la copie locale sont conservées.");
    if(choice==='local'&&this.checkoutConflict())throw Error('Un achat ou son stock a changé ailleurs. Reprends les données partagées avant de valider à nouveau.');
    if(choice==='local'&&next.conflicts.some(c=>c.reason==='structure-changed'))throw Error('Conflit de structure : exporter votre version avant de reprendre la version partagée.');
    const base=map(next.conflictBase||array(cells(next.rows))),ours=map(next.want),result=cells(next.incoming);
    next.drafts.push({time:new Date().toISOString(),data:this.view()});
    const bad=next.conflicts.map(c=>JSON.parse(c.key));
    const related=(a,b)=>a.slice(0,Math.min(a.length,b.length)).every((p,i)=>p===b[i]);
    for(const change of changes(base,ours)){
      if(choice==='remote'&&bad.some(p=>related(p,JSON.parse(change.key))))continue;
      if(change.deleted)result.delete(change.key);else result.set(change.key,clone(change.value));
    }
    next.rows=next.incoming;next.want=array(result);next.incoming=null;next.conflicts=[];delete next.conflictBase;delete next.conflictOrigin;
    this.persist(next);this.notify();
  }
  async resumeSharedWithoutPrompt(){
    const prior=this.state;
    if(!prior?.incoming||!prior.conflicts.length||prior.attempt)return false;
    const base=map(prior.conflictBase||array(cells(prior.rows))),ours=map(prior.want),incoming=cells(prior.incoming);
    const delta=changes(base,ours),blocked=prior.conflicts.map(c=>JSON.parse(c.key));
    const planning=new Set(['plans','feedback','parking','trash','stock','recipes','weeklyRecipeAwards']);
    const related=(left,right)=>left.slice(0,Math.min(left.length,right.length)).every((part,i)=>part===right[i]);
    const purchase=delta.some(finalizesPurchase)||prior.conflicts.some(c=>c.reason==='duplicate-purchase');
    // Keep a move or a recipe/planning edit together when one of its records collides.
    const planningCollision=blocked.some(path=>planning.has(path[0]));
    const stockArea=root=>stockEditFields.has(root)||['shoppingCatalog','shoppingRouting','shoppingProductRoutes'].includes(root);
    const stockCollision=blocked.some(path=>stockArea(path[0]));
    let merged=incoming;
    if(!purchase&&prior.conflictOrigin==='remote'){
      const independent=new Map(base);
      for(const change of delta){
        const path=JSON.parse(change.key);
        if(blocked.some(conflict=>related(conflict,path))||planningCollision&&planning.has(path[0])||
          stockCollision&&stockArea(path[0]))continue;
        if(change.deleted)independent.delete(change.key);
        else independent.set(change.key,change.value);
      }
      const result=mergeRemote(base,independent,incoming);
      if(!result.conflicts.length)merged=result.cells;
    }
    const archived={time:new Date().toISOString(),data:this.view(),reason:'sync-conflict-archive'};
    const next={...prior,rows:prior.incoming,want:array(merged),incoming:null,conflicts:[],
      drafts:[...(prior.drafts||[]),archived]};
    delete next.conflictBase;delete next.conflictOrigin;
    // Do not issue an undo against changes that have just been set aside.
    next.actions=(prior.actions||[]).filter(action=>action.changes.every(change=>
      equal(merged.get(change.key),change.deleted?undefined:change.value)));
    // A fallback write can use IndexedDB. Do not apply or send anything until
    // both the local copy and the new baseline are durable in the same record.
    try{
      this.storage.setItem(this.storageKey,JSON.stringify(next));
      await this.storage.flush?.(this.storageKey);
    }catch(error){
      const cause=new Error(error.message,{cause:error});
      cause.bazarRecoveryWrite=true;throw cause;
    }
    if(this.state!==prior)return false;
    this.state=next;
    this.hasDurableState=true;
    this.notify();
    return true;
  }

  async readRemote(){
    const known=!this.state.attempt&&!this.state.conflicts.length&&this.confirmedRead?.rows===this.state.rows
      ?this.confirmedRead.revision:undefined;
    const rows=await this.remote.read(known);
    if(rows===null)return;
    this.receive(rows);
    if(!this.state.attempt&&!this.state.conflicts.length){
      this.confirmedRead={rows:this.state.rows,revision:rows.reduce((max,row)=>Math.max(max,Number(row.revision)),0)};
    }
  }
  independentPlanning(diff){
    const paths=diff.map(change=>[JSON.parse(change.key),change]);
    if(!paths.some(([path])=>path[0]==='plans'))return [];
    // A meal move can carry its feedback and remove an item from parking or
    // the trash. Send those records with the calendar, in the same commit.
    if(paths.some(([path])=>path[0]==='stock'))return [];
    const domains=new Set(['plans','feedback','parking','trash']);
    const confirmed=this.state.rows.filter(row=>!row.deleted&&row.path[0]==='recipes');
    const recipes=inflate(cells(confirmed)).recipes||[];
    const known=new Set(recipes.map(recipe=>recipe.id));
    const planning=paths.filter(([path])=>domains.has(path[0])).map(([,change])=>change);
    for(const change of planning){
      const value=change.value?.value;
      const entries=Array.isArray(value)?value:[value];
      if(entries.some(entry=>{
        const id=entry?.recipeId||entry?.meal?.recipeId;
        return id&&!known.has(id);
      }))return [];
    }
    return planning;
  }
  sendableBatch(diff,planningOnly){
    if(planningOnly)return this.independentPlanning(diff);
    if(diff.length<=syncBatchLimit)return diff;
    const planning=this.independentPlanning(diff);
    if(planning.length&&planning.length<diff.length&&planning.length<=syncBatchLimit)return planning;
    // Never divide a checkout operation or separate it from inventory credits.
    if(diff.some(change=>finalizesPurchase(change)||JSON.parse(change.key)[0]==='inventory'))return diff;
    const carried=carryOverBatch(cells(this.state.rows),map(this.state.want),diff,syncBatchLimit);
    return carried.length?carried:diff;
  }
  async flush({planningOnly=false}={}){
    if(this.busy)return;this.busy=true;
    try{
      // A transport failure may hide a successful commit. Retry the same ID.
      if(this.state.attempt)await this.sendAttempt({planningOnly});
      await this.readRemote();
      if(this.state.conflicts.length)return;
      for(let loop=0;loop<5;loop++){
        const pending=this.pending();
        const diff=this.sendableBatch(pending,planningOnly);
        if(!diff.length)return;
        const revisions=new Map(this.state.rows.map(r=>[key(r.path),Number(r.revision)]));
        const batch=diff.map(c=>({path:JSON.parse(c.key),value:c.value,deleted:c.deleted,expected:revisions.get(c.key)||0}));
        if(batch.length>10000)throw Error('Trop de modifications : conservation locale, aucun remplacement global.');
        const next=clone(this.state);next.attempt={id:crypto.randomUUID(),cursor:Math.max(0,...next.rows.map(r=>Number(r.revision))),changes:batch};
        this.persist(next);await this.sendAttempt({planningOnly});
        if(this.state.conflicts.length)return;
      }
    }finally{this.busy=false;}
  }
  async sendAttempt({planningOnly=false}={}){
    await this.storage.flush?.(this.storageKey);
    const attempt=clone(this.state.attempt);
    let answer;
    try{answer=await this.remote.commit(attempt);}
    catch(error){
      if(error.code!=='57014'||!/^canceling statement due to statement timeout/i.test(error.message)||
        attempt.changes.length<=syncBatchLimit||!this.remote.receipt)throw error;
      // PostgreSQL rolled back the timed-out statement. An earlier transport
      // failure may still have followed a commit, so check its durable receipt.
      answer=await this.remote.receipt(attempt.id);
      if(!answer){
        const pending=this.pending(),smaller=this.sendableBatch(pending,planningOnly);
        if(!smaller.length||smaller.length>=attempt.changes.length)throw error;
        this.persist({...this.state,attempt:null});
        return;
      }
    }
    if(!answer?.accepted){
      const next=clone(this.state);next.attempt=null;this.persist(next);
      this.receive(await this.remote.read());
      if(!this.state.conflicts.length)throw Error('Modification refusée ; conservée sur cet appareil.');
      return;
    }
    if(!Array.isArray(answer.records)||answer.records.length!==attempt.changes.length)throw Error('Réponse distante incomplète ; reprise requise.');
    const returned=new Map(answer.records.map(r=>[key(r.path),r]));
    const next=clone(this.state),rows=new Map(next.rows.map(r=>[key(r.path),r]));
    for(const change of attempt.changes){
      const r=returned.get(key(change.path));
      if(!r||r.deleted!==change.deleted||(!r.deleted&&!equal(r.value,change.value))||!Number.isSafeInteger(Number(r.revision)))throw Error('Réponse distante différente ; arrêt sécurisé.');
      rows.set(key(r.path),{path:r.path,payload:r.value,revision:Number(r.revision),deleted:r.deleted});
    }
    next.rows=[...rows.values()];next.attempt=null;this.persist(next);this.notify();
  }
}
