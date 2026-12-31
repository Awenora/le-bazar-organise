import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {CloudEngine} from '../cloud/engine.mjs';
import {flatten,inflate} from '../cloud/records.mjs';
import {mergeRemote} from '../cloud/synchronised-purchases.mjs';
const require=createRequire(import.meta.url);
const checkout=require('../courses-checkout-model.js');
const old='2026-12-07',moved='2026-12-21';
const order=key=>({key,text:'Achat',shoppingWeek:old,...(key.startsWith('one-off-')?{oneOff:true}:{automaticRestock:{catalogId:'p',cycle:1}})});
const identity=(key,store='Lidl')=>JSON.stringify(['manual:'+key,store,'Achats']);
const paid={applied:true,finalized:true,quantity:2,unit:'paquet',stockId:'stock'};
const rows=(data,revision)=>[...flatten(data)].map(([key,payload])=>({path:JSON.parse(key),payload,revision,deleted:false}));
const storage=()=>({getItem:()=>null,setItem(){}});

test('un appareil en retard abandonne les reports déjà achetés et transmet ses autres modifications',async()=>{
 const ids=['one-off-1','automatic-restock:p:1'];
 const older={manualShopping:[...ids.map(order),order('one-off-unpaid')],
  automaticRestock:{p:{week:old,key:ids[1],cycle:1}},shoppingStockReceipts:{[old]:Object.fromEntries(ids.map(key=>[identity(key),{applied:false}]))},
  inventory:{items:[{id:'stock',quantity:1}]},plans:{}};
 const local=structuredClone(older),shared=structuredClone(older);
 local.manualShopping=local.manualShopping.map(row=>({...row,shoppingWeek:moved}));
 local.automaticRestock.p.week=moved;
 local.shoppingStockReceipts={[old]:{},[moved]:Object.fromEntries(ids.map(key=>[identity(key),{applied:false}]))};
 local.shoppingQuantities={[moved]:{[identity(ids[0])]:{quantity:2},[identity('one-off-unpaid')]:{quantity:3}}};
 local.shoppingCaddie={[moved]:{[identity(ids[1])]:true,[identity('one-off-unpaid')]:true}};
 local.plans['2026-12-23']={midi:{recipeId:'recette'}};
 shared.shoppingStockReceipts[old]=Object.fromEntries(ids.map(key=>[identity(key),paid]));
 shared.inventory.items[0].quantity=5;
 shared.plans['2026-12-24']={soir:{recipeId:'autre-recette'}};
 let sharedRows=rows(shared,2),commits=0;
 const remote={read:async()=>structuredClone(sharedRows),async commit(attempt){
  commits++;
  const records=attempt.changes.map(c=>({path:c.path,value:c.value,deleted:c.deleted,revision:3}));
  const next=new Map(sharedRows.map(r=>[JSON.stringify(r.path),r]));
  for(const r of records)next.set(JSON.stringify(r.path),{...r,payload:r.value});
  sharedRows=[...next.values()];
  return {accepted:true,records};
 }};
 const phone=new CloudEngine({storage:storage(),storageKey:'phone',remote});
 phone.initialize(rows(older,1));
 phone.edit(phone.view(),local);
 await phone.flush();
 assert.equal(phone.state.conflicts.length,0);
 const pc=new CloudEngine({storage:storage(),storageKey:'pc',remote});
 pc.initialize(rows(older,1));
 await pc.flush();
 assert.deepEqual(phone.view(),pc.view());
 assert.deepEqual(Object.keys(pc.view().plans).sort(),['2026-12-23','2026-12-24']);
 assert.equal(pc.view().inventory.items[0].quantity,5);
 assert.equal(pc.view().automaticRestock.p.week,old);
 assert.equal(pc.view().manualShopping.find(row=>row.key==='one-off-unpaid').shoppingWeek,moved);
 assert.equal(pc.view().shoppingCaddie[moved][identity('one-off-unpaid')],true);
 assert.equal(pc.view().shoppingCaddie[moved][identity(ids[1])],undefined);
 assert.equal(pc.view().shoppingQuantities[moved][identity('one-off-unpaid')].quantity,3);
 assert.deepEqual(pc.view().shoppingStockReceipts[old],shared.shoppingStockReceipts[old]);
 assert.equal(commits,1);
});

test('un report déjà publié ne peut être racheté, même après changement de magasin ou de semaine',()=>{
 const keys=['one-off-1','automatic-restock:p:1'];
 const data={inventory:{items:[{id:'stock',quantity:5}]},shoppingStockReceipts:{[old]:Object.fromEntries(keys.map(key=>[identity(key),paid]))}};
 const items=keys.map(key=>({key,manual:true,identity:identity(key,'Intermarché')}));
 const fresh={key:'automatic-restock:p:2',manual:true,identity:identity('automatic-restock:p:2')};
 data.shoppingCaddie={[moved]:Object.fromEntries(items.map(item=>[item.identity,true]))};
 assert.deepEqual(checkout.listed(data,moved,[...items,fresh]),[fresh]);
 assert.equal(checkout.validate(data,moved,items,{}),0);
 assert.equal(data.inventory.items[0].quantity,5);
});

test('deux validations concurrentes du même achat restent protégées même entre des semaines différentes',()=>{
 const key='one-off-1',item=order(key),base={manualShopping:[item],shoppingStockReceipts:{}};
 const local={...base,manualShopping:[{...item,shoppingWeek:moved}],shoppingStockReceipts:{[moved]:{[identity(key)]:paid}}};
 const remote={...base,shoppingStockReceipts:{[old]:{[identity(key)]:paid}}};
 const merged=mergeRemote(flatten(base),flatten(local),flatten(remote));
 assert.ok(merged.conflicts.length);
 assert.deepEqual(inflate(merged.cells),remote);
});

test('le report conserve les achats et leurs coches quand la liste partagée a été réindexée',()=>{
 const keys=['one-off-1','automatic-restock:p:1'];
 const other=order('one-off-removed');
 const replaced=Object.fromEntries(keys.map(key=>[identity(key),true]));
 const pending=Object.fromEntries(keys.map(key=>[identity(key),{applied:false}]));
 const base={manualShopping:[other,...keys.map(order)],shoppingCaddie:{[old]:replaced},
  shoppingStockReceipts:{[old]:pending},inventory:{items:[{id:'stock',quantity:1}]}};
 const local={...structuredClone(base),manualShopping:[other,...keys.map(key=>({...order(key),shoppingWeek:moved}))],
  shoppingCaddie:{[old]:{},[moved]:replaced},shoppingStockReceipts:{[old]:{},[moved]:pending}};
 const remote=structuredClone(base);
 remote.manualShopping.shift();
 remote.inventory.items[0].quantity=5;

 const phone=new CloudEngine({storage:storage(),storageKey:'phone',remote:{}});
 phone.initialize(rows(base,1));
 phone.edit(phone.view(),local);
 phone.receive(rows(remote,2));

 assert.deepEqual(phone.state.conflicts,[]);
 assert.deepEqual(phone.view().manualShopping,keys.map(key=>({...order(key),shoppingWeek:moved})));
 assert.deepEqual(phone.view().shoppingCaddie[moved],replaced);
 assert.deepEqual(phone.view().shoppingStockReceipts[moved],pending);
 assert.equal(phone.view().inventory.items[0].quantity,5);

 remote.manualShopping[0].text='Modifié dans la version partagée';
 const realConflict=mergeRemote(flatten(base),flatten(local),flatten(remote));
 assert.ok(realConflict.conflicts.length);
 assert.deepEqual(inflate(realConflict.cells),remote);
});

test('un ancien faux conflit enregistré localement est réévalué après rechargement',()=>{
 const first=order('one-off-removed'),remaining=order('one-off-carried');
 const base={manualShopping:[first,remaining],inventory:{items:[{id:'stock',quantity:1}]}};
 const shared={manualShopping:[remaining],inventory:{items:[{id:'stock',quantity:4}]}};
 const carried={...remaining,shoppingWeek:moved};
 const local={...base,manualShopping:[first,carried]};
 let saved;
 const cache={getItem:()=>saved??null,setItem:(key,raw)=>{saved=raw;}};
 const engine=new CloudEngine({storage:cache,storageKey:'phone',remote:{}});
 engine.initialize(rows(base,1));
 engine.edit(base,shared);
 engine.edit(base,local);
 assert.equal(engine.state.conflictOrigin,'local');
 assert.ok(engine.state.conflicts.length);
 const previouslySaved=saved;
 const cached=new CloudEngine({storage:cache,storageKey:'phone',remote:{}});
 assert.equal(cached.retrySavedCarryOver(),true);
 assert.deepEqual(cached.state.conflicts,[]);
 assert.deepEqual(cached.view().manualShopping,[first,carried]);
 assert.equal(cached.state.attempt,null);
 cached.receive(rows(shared,3));
 assert.deepEqual(cached.view().manualShopping,[carried]);

 saved=previouslySaved;
 const genuine={...shared,manualShopping:[{...remaining,text:'Vraie modification'}]};
 const restarted=new CloudEngine({storage:cache,storageKey:'phone',remote:{}});
 restarted.receive(rows(genuine,2));
 assert.ok(restarted.state.conflicts.length);
 restarted.receive(rows(shared,3));
 assert.deepEqual(restarted.state.conflicts,[]);
 assert.deepEqual(restarted.view().manualShopping,[carried]);
 assert.equal(restarted.view().inventory.items[0].quantity,4);
 assert.ok(restarted.state.drafts.some(draft=>draft.reason==='reconciled-purchases'));
});

test('la fenêtre de conflit se ferme automatiquement après la reprise de la synchronisation',()=>{
 const dialog={open:false,close(){this.open=false;}};
 const buttons=new Map();
 const elements=new Map([['#dialog',dialog],['#import',{}],['#settings',{}]]);
 const cloud={engine:{state:{conflicts:[{key:'["manualShopping"]'}]},checkoutConflict:()=>false,view:()=>({})}};
 const noop=()=>{};
 const stub={window:{BazarCloud:cloud},navigator:{onLine:true},page:'Budget',phoneAppearanceLocked:false,data:{},document:{
   querySelector:selector=>elements.get(selector),addEventListener:noop
 },performance:{now:()=>0},save:noop,
 $:selector=>elements.get(selector)||buttons.get(selector),
 modal:()=>{
   dialog.open=true;
   for(const name of ['cloudCompare','cloudKeep','cloudRemote','cloudLater']){
     buttons.set('#'+name,{isConnected:true,closest:()=>dialog});
   }
 }};
 for(const name of ['render','shopping','planning','catalogPage','notebooks','stockRoomRender','reserves','budgetRender'])stub[name]=noop;
 runInNewContext(readFileSync(new URL('../cloud/integration.js',import.meta.url),'utf8'),stub);

 assert.equal(dialog.open,false);
 cloud.remoteReady=true;
 cloud.tryApply();
 assert.equal(dialog.open,true);
 cloud.engine.state={conflicts:[]};
 cloud.maintenanceReady=true;
 cloud.tryApply();
 assert.equal(dialog.open,false);
});

test('les anciennes images du foyer ne sont pas remises dans la file de synchronisation',async()=>{
 const {pendingMedia}=await import('../cloud/media.mjs');
 const shared={recipes:[
   {id:'ancienne',photo:'assets/photo-indisponible.webp'},
   {id:'modifiee',photo:'assets/ancien-format.jpg'}
 ],profileAvatars:{ancien:'assets/avatar-indisponible.webp'}};
 const device=structuredClone(shared);
 device.recipes.reverse();
 device.recipes[0].photo='data:image/png;base64,AAA';
 device.recipes.push({id:'nouvelle',photo:'assets/nouvelle.webp'},{id:'stockee',photo:'https://example.test/stockee.webp'});
 device.profileAvatars.nouveau='assets/avatar-nouveau.webp';
 assert.deepEqual(pendingMedia(device,rows(shared,1),new Map(),url=>url.includes('stockee')),[
  {value:'data:image/png;base64,AAA',path:['recipes','0','photo'],recipeId:'modifiee'},
  {value:'assets/nouvelle.webp',path:['recipes','2','photo'],recipeId:'nouvelle'},
  {value:'assets/avatar-nouveau.webp',path:['profileAvatars','nouveau']}
 ]);
});

test('une photo bloque son envoi sans retarder les repas dont la recette est deja partagee',async()=>{
 const confirmed={recipes:[{id:'existante'}],plans:{[old]:{midi:{recipeId:'existante'}}},
  parking:[{id:'repas-en-attente',meal:{recipeId:'existante'}}]};
 let sharedRows=rows(confirmed,1);
 const transmitted=[];
 const remote={read:async()=>structuredClone(sharedRows),async commit(attempt){
  const records=attempt.changes.map(c=>({path:c.path,value:c.value,deleted:c.deleted,revision:2}));
  transmitted.push(...records.map(r=>r.path));
  sharedRows.push(...records.map(r=>({...r,payload:r.value})));
  return {accepted:true,records};
 }};
 const engine=new CloudEngine({storage:storage(),storageKey:'planning-photos',remote});
 engine.initialize(sharedRows);
 const before=engine.view(),edited=structuredClone(before);
 edited.recipes.push({id:'nouvelle',photo:'assets/photo-indisponible.webp'});
 edited.plans[moved]={midi:{recipeId:'nouvelle'},soir:{recipeId:'existante'}};
 engine.edit(before,edited);
 assert.deepEqual(engine.independentPlanning(engine.pending()),[]);
 const independent=structuredClone(edited);
 delete independent.plans[moved].midi;
 engine.edit(edited,independent);
 const coordinated=structuredClone(independent);
 coordinated.feedback={test:{likes:['profil']}};
 coordinated.parking=[];
 delete coordinated.plans[old].midi;
 engine.edit(independent,coordinated);
 const stockChange={...coordinated,stock:{farine:true}};
 engine.edit(coordinated,stockChange);
 assert.deepEqual(engine.independentPlanning(engine.pending()),[]);
 engine.edit(stockChange,coordinated);
 await engine.flush({planningOnly:true});
 const paths=transmitted.map(path=>path.join('/'));
 assert.ok(paths.includes('plans/'+moved+'/soir'));
 assert.ok(paths.includes('plans/'+old+'/midi'));
 assert.ok(paths.some(path=>path.startsWith('feedback/')));
 assert.ok(paths.some(path=>path.startsWith('parking/')));
 assert.ok(paths.every(path=>!path.startsWith('recipes')));
 assert.equal(engine.view().recipes.find(recipe=>recipe.id==='nouvelle').photo,'assets/photo-indisponible.webp');
 assert.ok(engine.pending().some(change=>JSON.parse(change.key)[0]==='recipes'));
});

test('un report volumineux peut reprendre après annulation SQL sans séparer les lignes de chaque achat',async()=>{
 const ids=Array.from({length:18},(_,index)=>'one-off-test-'+index);
 const stock={items:[{id:'farine',quantity:7}]};
 const tags=Object.fromEntries(ids.map(id=>[identity(id),{quantity:2,unit:'paquet',needAtEdit:1}]));
 const picked=Object.fromEntries(ids.map(id=>[identity(id),true]));
 const unconfirmed=Object.fromEntries(ids.map(id=>[identity(id),{applied:false}]));
 const base={manualShopping:ids.map(order),inventory:stock,
  shoppingQuantities:{[old]:tags},shoppingCaddie:{[old]:picked},shoppingStockReceipts:{[old]:unconfirmed},
  recipes:[{id:'recette'}],plans:{}};
 const target={...base,manualShopping:base.manualShopping.map(row=>({...row,shoppingWeek:moved})),
  shoppingQuantities:{[old]:{},[moved]:tags},shoppingCaddie:{[old]:{},[moved]:picked},shoppingStockReceipts:{[old]:{},[moved]:unconfirmed},
  plans:{[moved]:{midi:{recipeId:'recette'}}}};
 let shared=rows(base,1),receiptChecks=0,largeRequests=0,first;
 const remote={read:async()=>structuredClone(shared),receipt:async()=>{receiptChecks++;return null;},async commit(attempt){
  if(attempt.changes.length>120){
   largeRequests++;
   throw Object.assign(Error('canceling statement due to statement timeout'),{code:'57014'});
  }
  first??=attempt.changes;
  const records=attempt.changes.map(c=>({path:c.path,value:c.value,deleted:c.deleted,revision:2}));
  const current=new Map(shared.map(r=>[JSON.stringify(r.path),r]));
  for(const record of records)current.set(JSON.stringify(record.path),{...record,payload:record.value});
  shared=[...current.values()];
  const state=inflate(new Map(shared.filter(r=>!r.deleted).map(r=>[JSON.stringify(r.path),r.payload])));
  for(const row of state.manualShopping){
   assert.equal(state.shoppingQuantities[row.shoppingWeek][identity(row.key)].quantity,2);
   assert.equal(state.shoppingCaddie[row.shoppingWeek][identity(row.key)],true);
   assert.equal(state.shoppingStockReceipts[row.shoppingWeek][identity(row.key)].applied,false);
  }
  assert.deepEqual(state.inventory,stock);
  return {accepted:true,records};
 }};
 const engine=new CloudEngine({storage:storage(),storageKey:'reprise-report',remote});
 engine.initialize(shared);
 engine.edit(engine.view(),target);
 const revision=new Map(shared.map(r=>[JSON.stringify(r.path),r.revision]));
 engine.persist({...engine.state,attempt:{id:'ancienne-requete',cursor:1,changes:engine.pending().map(c=>({
  path:JSON.parse(c.key),value:c.value,deleted:c.deleted,expected:revision.get(c.key)||0
 }))}});
 for(let count=0;count<8&&engine.pending().length;count++)await engine.flush();
 assert.ok(first.every(change=>change.path[0]==='plans'));
 assert.equal(largeRequests,1);
 assert.equal(receiptChecks,1);
 assert.equal(engine.state.conflicts.length,0);
 assert.equal(engine.pending().length,0);
 assert.deepEqual(engine.view(),target);
});

test('un reçu existant confirme la transaction originale malgré le délai de sa relance',async()=>{
 const base={plans:{},recipes:[{id:'recette'}]};
 const desired={...base,plans:Object.fromEntries(Array.from({length:65},(_,index)=>['jour-'+index,{midi:{recipeId:'recette'}}]))};
 let current=rows(base,1),calls=0,readReceipts=0;
 const remote={read:async()=>structuredClone(current),async commit(attempt){
  calls++;
  if(calls===1)throw Error('Connexion interrompue');
  throw Object.assign(Error('canceling statement due to statement timeout'),{code:'57014'});
 },async receipt(id){
  readReceipts++;
  assert.equal(id,original.id);
  return {accepted:true,records:applied};
 }};
 const engine=new CloudEngine({storage:storage(),storageKey:'reponse-interrompue',remote});
 engine.initialize(current);
 engine.edit(engine.view(),desired);
 await assert.rejects(engine.flush(),/Connexion interrompue/);
 const original=engine.state.attempt;
 assert.ok(original.changes.length>120);
 const applied=original.changes.map(c=>({path:c.path,value:c.value,deleted:c.deleted,revision:2}));
 current=[...current,...applied.map(r=>({...r,payload:r.value}))];
 await engine.flush();
 assert.equal(calls,2);
 assert.equal(readReceipts,1);
 assert.equal(engine.state.attempt,null);
 assert.equal(engine.pending().length,0);
 assert.deepEqual(engine.view(),desired);
});

test('le téléphone reprend les modifications partagées et retient les changements indépendants après avoir sauvegardé son conflit',async()=>{
 const base={plans:{[old]:{midi:{recipeId:'base'}}},notes:'Départ'};
 const engine=new CloudEngine({storage:storage(),storageKey:'phone',remote:{}});
 engine.initialize(rows(base,1));
 engine.edit(engine.view(),{...base,plans:{[old]:{midi:{recipeId:'local'}}},notes:'Note locale'});
 engine.receive(rows({...base,plans:{[old]:{midi:{recipeId:'partage'}}}},2));
 assert.equal(await engine.resumeSharedWithoutPrompt(),true);
 assert.equal(engine.state.conflicts.length,0);
 assert.equal(engine.view().plans[old].midi.recipeId,'partage');
 assert.equal(engine.view().notes,'Note locale');
 assert.deepEqual(engine.pending().map(change=>JSON.parse(change.key)),[['notes']]);
 assert.equal(engine.state.drafts.at(-1).data.plans[old].midi.recipeId,'local');
 assert.equal(await engine.resumeSharedWithoutPrompt(),false);
});

test('la reprise automatique ne rejoue jamais un achat déjà validé sur un autre appareil',async()=>{
 const id='one-off-mobile',item=order(id);
 const base={manualShopping:[item],shoppingStockReceipts:{},inventory:{items:[{id:'stock',quantity:1}]}};
 const local={...structuredClone(base),manualShopping:[{...item,shoppingWeek:moved}],
  shoppingStockReceipts:{[moved]:{[identity(id)]:paid}},inventory:{items:[{id:'stock',quantity:3}]}};
 const remote={...structuredClone(base),shoppingStockReceipts:{[old]:{[identity(id)]:paid}},
  inventory:{items:[{id:'stock',quantity:3}]}};
 const engine=new CloudEngine({storage:storage(),storageKey:'phone',remote:{}});
 engine.initialize(rows(base,1));engine.edit(base,local,{page:'Courses'});engine.receive(rows(remote,2));
 assert.equal(engine.state.conflicts[0].reason,'duplicate-purchase');
 assert.equal(await engine.resumeSharedWithoutPrompt(),true);
 assert.deepEqual(engine.view(),remote);
 assert.deepEqual(engine.pending(),[]);
 assert.equal(engine.state.drafts.at(-1).data.shoppingStockReceipts[moved][identity(id)].finalized,true);
});

test('la reprise attend une copie réellement durable et laisse le conflit intact si le stockage échoue',async()=>{
 let fail=false;
 const cache={...storage(),async flush(){if(fail)throw Error('Stockage indisponible');}};
 const engine=new CloudEngine({storage:cache,storageKey:'tablet',remote:{}});
 engine.initialize(rows({notes:'Départ'},1));
 engine.edit(engine.view(),{notes:'Local'});engine.receive(rows({notes:'Partagé'},2));
 fail=true;
 await assert.rejects(engine.resumeSharedWithoutPrompt(),/Stockage indisponible/);
 assert.equal(engine.view().notes,'Local');
 assert.equal(engine.state.conflicts.length,1);
 assert.equal(engine.state.drafts.length,0);
 fail=false;
 assert.equal(await engine.resumeSharedWithoutPrompt(),true);
 assert.equal(engine.view().notes,'Partagé');
 assert.equal(engine.state.drafts.at(-1).data.notes,'Local');
});
