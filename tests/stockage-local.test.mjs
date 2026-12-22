import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {CloudEngine} from '../cloud/engine.mjs';
import {encodeCache,decodeCache} from '../cloud/cache-codec.mjs';
import {encodeFamilyCache,decodeFamilyCache} from '../cloud/family-cache.mjs';
import {flatten} from '../cloud/records.mjs';

const initial={recipes:[{id:'pate',name:'Pâtes',ingredients:['Sel'],photo:'ABCD'.repeat(800)}],manualShopping:[],notes:'',profile:'a'};
function records(view,revision=1){
  return [...flatten(view)].map(([key,payload])=>({path:JSON.parse(key),payload,revision,deleted:false}));
}
const quota=()=>new DOMException('Stockage local plein','QuotaExceededError');
function device(){
  const files=new Map();
  let blockKey=null;
  const storage={
    getItem:key=>files.get(key)??null,
    setItem(key,value){if(key===blockKey)throw quota();files.set(key,value);},
    removeItem:key=>files.delete(key),
  };
  return {files,storage,block(key){blockKey=key;}};
}

test('le nouveau format reconstitue exactement une copie ancienne et ses changements non envoyés',()=>{
  const {storage}=device();
  const engine=new CloudEngine({storage,storageKey:'foyer',remote:{}});
  engine.initialize(records(initial),initial);
  const old=engine.view();
  const edited=structuredClone(old);
  edited.recipes[0].name='Pâtes fraîches';
  engine.edit(old,edited);
  const raw=storage.getItem('foyer');
  assert.equal(decodeFamilyCache(encodeCache(raw)),raw);
  for(const compress of [true,false]){
    const compact=encodeFamilyCache(raw,{compress});
    assert.deepEqual(JSON.parse(decodeFamilyCache(compact)),JSON.parse(raw));
  }
  assert.ok(encodeFamilyCache(raw,{compress:false}).length<raw.length);
});

test('une préférence pleine n’altère pas les données familiales et se recharge séparément',()=>{
  const {storage,block,files}=device();
  const open=()=>new CloudEngine({storage,displayStorage:storage,storageKey:'foyer',remote:{}});
  const engine=open();
  engine.initialize(records(initial),initial);
  const baseline=files.get('foyer');
  const before=engine.view();
  const display={...before,profile:'b'};
  assert.equal(engine.edit(before,display),false);
  assert.equal(files.get('foyer'),baseline);
  assert.equal(open().view().profile,'b');
  block('bazar-display:foyer');
  assert.throws(()=>engine.edit(display,{...display,profile:'c'}),error=>error.bazarDisplayOnly&&error.name==='QuotaExceededError');
  assert.equal(engine.view().profile,'b');
  engine.edit(display,{...display,notes:'Note familiale',profile:'c'});
  const copy=open();
  assert.equal(copy.view().notes,'Note familiale');
  assert.equal(copy.view().profile,'c');
  assert.equal(copy.pending().length,1);
});

test('une interruption après un envoi conserve la tentative et la synchronisation se termine sans doublon',async()=>{
  const {storage}=device();
  let remoteRows=records(initial),reply=null,commits=0;
  const remote={read:async()=>structuredClone(remoteRows),async commit(attempt){
    if(reply){assert.equal(attempt.id,reply.id);return reply.answer;}
    commits++;
    const updates=attempt.changes.map(change=>({...change,revision:2}));
    const changedKeys=new Set(updates.map(x=>JSON.stringify(x.path)));
    remoteRows=remoteRows.filter(row=>!changedKeys.has(JSON.stringify(row.path)));
    remoteRows.push(...updates.map(x=>({path:x.path,payload:x.value,revision:x.revision,deleted:x.deleted})));
    reply={id:attempt.id,answer:{accepted:true,records:updates}};
    throw Error('Connexion interrompue après réception.');
  }};
  const open=()=>new CloudEngine({storage,displayStorage:storage,storageKey:'foyer',remote});
  const first=open();first.initialize(remoteRows,initial);
  const before=first.view();
  first.edit(before,{...before,notes:'À conserver'});
  await assert.rejects(first.flush(),/interrompue/);
  const second=open();
  assert.equal(second.view().notes,'À conserver');
  await second.flush();
  assert.equal(second.pending().length,0);
  assert.equal(second.state.attempt,null);
  assert.equal(commits,1);
});

test('une copie locale ancienne confronte ses modifications à la version distante avant de les envoyer',async()=>{
  const {storage}=device();
  const start=records(initial);
  let commits=0;
  const remote={read:async()=>records({...initial,notes:'Version distante'},2),commit:async()=>{commits++;}};
  const engine=new CloudEngine({storage,storageKey:'foyer',remote});
  engine.initialize(start,initial);
  const before=engine.view();
  engine.edit(before,{...before,notes:'Version locale'});
  await engine.flush();
  assert.equal(commits,0);
  assert.equal(engine.view().notes,'Version locale');
  assert.equal(engine.conflictExport().partagee.notes,'Version distante');
});

test('une migration interrompue laisse les anciens fichiers complets et réessaie sans duplication',async()=>{
  const {storage,files,block}=device();
  const old='bazar-cloud-cache:foyer:old', next='bazar-cloud-cache-v2:foyer:new', journal='bazar-course-selection:';
  storage.setItem(old,'ancien cache');storage.setItem(journal+old,'coches');
  const source=readFileSync(new URL('../cloud/bootstrap.mjs',import.meta.url),'utf8');
  const migration=source.slice(source.indexOf('async function migrateFamilyCache('),source.indexOf('function reserveCache('));
  const context=vm.createContext({localStorage:storage,native:{get:storage.getItem,set:storage.setItem,remove:storage.removeItem},
    store:{...storage,flush:async()=>{}},reserveCache:async()=>true,crypto:{randomUUID:()=> 'new'}});
  vm.runInContext(migration,context);
  const move=()=>vm.runInContext("migrateFamilyCache('bazar-cloud-cache:foyer:old','bazar-cloud-cache-v2:foyer:')",context);
  block(journal+next);
  assert.equal(await move(),old);
  assert.equal(files.get(old),'ancien cache');
  assert.equal(files.get(journal+old),'coches');
  assert.equal(files.has(next),false);
  block(null);
  assert.equal(await move(),next);
  assert.equal(files.get(next),'ancien cache');
  assert.equal(files.get(journal+next),'coches');
  assert.equal(files.has(old),false);
});

test('une migration interrompue après libération d’espace reprend depuis sa sauvegarde',async()=>{
  const {storage,files,block}=device();
  const oldKey='bazar-cloud-cache:foyer:old',newKey='bazar-cloud-cache-v2:foyer:new',prefix='bazar-course-selection:';
  const journals=[[prefix,'coches non envoyées']];
  const backup={oldKey,newKey,raw:encodeCache('{"recettes":"à conserver"}'),journals};
  const source=readFileSync(new URL('../cloud/bootstrap.mjs',import.meta.url),'utf8');
  const recovery=source.slice(source.indexOf('async function recoverFamilyCache('),source.indexOf('async function migrateFamilyCache('));
  let remaining=backup;
  const context=vm.createContext({localStorage:storage,native:{get:storage.getItem,set:storage.setItem,remove:storage.removeItem},
    store:{...storage,flush:async()=>{}},decodeCache,backup,migrationRecovery:{remove:async()=>{remaining=null;}}});
  vm.runInContext(recovery,context);
  const recover=()=>vm.runInContext('recoverFamilyCache(backup)',context);
  block(prefix+newKey);
  assert.equal(await recover(),oldKey);
  assert.equal(files.get(oldKey),backup.raw);
  assert.equal(remaining,backup);
  block(null);
  assert.equal(await recover(),newKey);
  assert.equal(files.get(newKey),decodeCache(backup.raw));
  assert.equal(files.get(prefix+newKey),'coches non envoyées');
  assert.equal(remaining,null);
});

test('une tentative ne part pas vers Supabase tant que la sauvegarde de secours est refusée',async()=>{
  const {storage}=device();
  let sends=0;
  const remote={read:async()=>records(initial),commit:async()=>{sends++;}};
  storage.flush=async()=>{throw quota();};
  const engine=new CloudEngine({storage,storageKey:'foyer',remote});
  engine.initialize(records(initial),initial);
  const before=engine.view();engine.edit(before,{...before,notes:'À envoyer quand la copie est durable'});
  await assert.rejects(engine.flush(),{name:'QuotaExceededError'});
  assert.equal(sends,0);
  assert.ok(engine.state.attempt);
});

test('le Restock attend les données partagées avant de modifier les courses',()=>{
  const source=readFileSync(new URL('../automatic-restock.js',import.meta.url),'utf8');
  const guarded=source.slice(source.indexOf(' const waitingForSharedData='),source.indexOf(' // The origin'));
  let reconciliations=0,saves=0;
  const cloud={maintenanceReady:false,engine:{state:{conflicts:[]}}};
  const ctx=vm.createContext({window:{BazarCloud:cloud},model:{reconcile:()=>{reconciliations++;return true;}},
    data:{},visualEditSession:null,reconciling:false,issues:new Map(),currentWeek:()=> '2026-12-21',
    familyShop:{withProductReadCache:read=>read()},familyProduct:()=>{},reportIssue:()=>{},
    render:()=>{},save:()=>{saves++;return true;}});
  vm.runInContext(guarded+'\n render();save();',ctx);
  assert.equal(reconciliations,0);
  assert.equal(saves,1); // An explicit edit can still be saved offline.
  cloud.maintenanceReady=true;
  vm.runInContext('render()',ctx);
  assert.equal(reconciliations,1);
  assert.equal(saves,2);
  cloud.engine.state.conflicts.push({key:'receipt'});
  vm.runInContext('model.invalidate();render();',ctx);
  assert.equal(reconciliations,1);
});
