import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {CloudEngine} from '../cloud/engine.mjs';
import {applyCourseWeekSelection,courseWeekSelection,recoverCourseSelections} from '../cloud/course-selection-journal.mjs';
import {flatten,inflate} from '../cloud/records.mjs';
import {encodeCache,decodeCache} from '../cloud/cache-codec.mjs';
const require=createRequire(import.meta.url);
const parser=require('../recipe-measure-model.js');
const writing=require('../recipe-writing.js');
require('../stock-rooms-model.js');
const official={catalogueSection:'commercial',catalogueOrigin:'excel'};
require('../courses-commercial-model.js');
const tools=require('../reserve-stock.js');
const family=require('../family-shopping-model.js');
const associations=require('../ingredient-replacements-model.js');
const routing=require('../courses-organisation-model.js');
const stock=require('../purchase-stock-model.js');
const needs=require('../shopping-needs.js');
const planningMeals=require('../planning-meals.js');
const checks=require('../courses-list-state.js');
const autoRestock=require('../automatic-restock-model.js');
const checkout=require('../courses-checkout-model.js');
const catalogue=require('../catalogue-familial-model.js');
const reconciliation=require('../catalogue-reconciliation-model.js');
const week='2026-11-30',today='2026-12-05';
const item=(identity,name)=>({identity,key:identity,name});
const a=item('a','Poivron'),b=item('b','Gruyère');
const stockRow={id:'a-stock',name:'Poivron',tableId:'table',unit:'pièce',quantity:1};
const base=()=>({recipes:[],shoppingCatalog:[],inventory:{categories:[],items:[structuredClone(stockRow)]},familyShopping:{stockRooms:{tables:[{id:'table',locationId:'kitchen'}]}}});
const picked={a:{stockId:'a-stock',quantity:2,unit:'pièce'}};

test('les sous-titres et les puces sont séparés des besoins et survivent à la sauvegarde',()=>{
 const date='2026-12-05',state=base(),raw='# Pour la sauce\n• 100 g de riz\nIngrédients liquides :\n– 200 ml de lait';
 const draft=writing.readIngredients(raw);
 assert.deepEqual(draft.ingredients,['100 g de riz','200 ml de lait']);
 assert.deepEqual(draft.ingredientHeadings,[{before:0,text:'Pour la sauce'},{before:1,text:'Ingrédients liquides'}]);
 state.recipes=[{id:'essai',name:'Essai',portions:2,...draft}];
 state.plans={[date]:{midi:{recipeId:'essai',portions:4}}};
 const restored=inflate(flatten(state));
 assert.deepEqual(writing.readIngredients(writing.writeIngredients(restored.recipes[0])),draft);
 const rows=needs.collect(restored,date,date,tools,date);
 assert.deepEqual(rows.flatMap(row=>row.uses.map(use=>[use.ingredientName,use.quantity,use.unit])),[['riz',200,'g'],['lait',400,'ml']]);
 state.recipes[0].ingredients=['Les ingrédients secs :','● 100 g de riz','Les ingrédients liquides & la garniture :','• 200 ml de lait'];
 assert.equal(parser.ingredientHeading('Les ingrédients liquides & la garniture :'),'Les ingrédients liquides & la garniture');
 assert.equal(parser.ingredientHeading('200 ml de sauce pour la garniture'),'');
 assert.deepEqual(needs.collect(state,date,date,tools,date),rows);
 assert.equal(tools.parseIngredient('● 100 g de riz').quantity,100);
 assert.deepEqual(parser.ingredientParts('Pour la sauce : 100 g de riz'),['100 g de riz']);
 assert.deepEqual(parser.ingredientParts('sauce'),['sauce']);
 assert.deepEqual(writing.readIngredients('• 100 g de riz',['• 100 g de riz']).ingredients,['• 100 g de riz']);
 assert.deepEqual(writing.readIngredients('100 g de riz',['• 100 g de riz']).ingredients,['• 100 g de riz']);
});

test('la préparation mélange les formats, garde les sauts et rend le HTML comme du texte',()=>{
 const rendered=writing.preparation(['Repos : 20 min','','# Montage','Faire **dorer**.','Servir *tiède* et ++couvrir++.','','3. Mélanger','4. Cuisson : 10 min','5. Enfourner','• Parsemer','- Laisser tiédir','<img onerror=alert(1)>']);
 assert.match(rendered,/<p>Repos : 20 min<\/p><h4>Montage<\/h4>/);
 assert.match(rendered,/<strong>dorer<\/strong>\.<br>Servir <em>tiède<\/em> et <u>couvrir<\/u>/);
 assert.match(rendered,/<ol start="3"><li value="3">Mélanger<\/li><\/ol><p>Cuisson : 10 min<\/p><ol start="5">/);
 assert.match(rendered,/<ul><li>Parsemer<\/li><li>Laisser tiédir<\/li><\/ul><p>&lt;img onerror=alert\(1\)&gt;<\/p>/);
 assert.equal(writing.preparation(['Ajouter le sucre.','Remuer.']),'<p>Ajouter le sucre.<br>Remuer.</p>');
});

test('les recettes supplémentaires et les anciens repas contribuent une fois chacun aux Courses',()=>{
 const state=base(),date='2026-12-05';
 state.recipes=[
  {id:'plat',name:'Plat',ingredients:['100 g de riz'],portions:2},
  {id:'dessert',name:'Dessert',ingredients:['200 g de riz'],portions:2},
  {id:'pause',name:'Pause cuisine',freeMeal:true,ingredients:[],portions:2}
 ];
 state.plans={[date]:{midi:{recipeId:'plat',portions:2},soir:{recipeId:null}}};
 const day=state.plans[date];
 planningMeals.insert(day,'repas-1',{recipeId:'dessert',period:'Dessert',portions:4});
 planningMeals.insert(day,'repas-2',{recipeId:'plat',period:'',portions:1});
 planningMeals.insert(day,'repas-3',{recipeId:'pause',period:''});
 planningMeals.insert(day,'repas-2',day['repas-2'],'midi');
 assert.deepEqual(planningMeals.entries(day).map(([id])=>id),['repas-2','midi','repas-1','repas-3']);
 assert.equal(planningMeals.label('midi',day.midi),'Midi');
 assert.equal(planningMeals.label('repas-2',day['repas-2']),'');
 const reloaded=inflate(flatten(state));
 assert.deepEqual(reloaded.plans,state.plans);
 const rows=needs.aggregate(needs.collect(reloaded,week,date,tools,today),{tools,storeOf:()=> 'Autres',familyOf:()=> 'Autres'});
 assert.equal(rows.length,1);
 assert.equal(rows[0].required,550);
 assert.deepEqual(new Set(rows[0].uses.map(use=>use.slot)),new Set(['midi','repas-1','repas-2']));
});

test('un dessert se glisse entre le midi et le soir sans changer les plats existants',()=>{
 const midi={recipeId:'plat'},soir={recipeId:'diner'},day={midi,soir};
 const before=planningMeals.beforePeriod(day,'Dessert');
 assert.equal(before,'soir');
 planningMeals.insert(day,'repas-dessert',{recipeId:'tarte',period:'Dessert'},before);
 assert.deepEqual(planningMeals.entries(day).map(([id])=>id),['midi','repas-dessert','soir']);
 assert.equal(day.midi,midi);
 assert.equal(day.soir,soir);
 assert.equal(planningMeals.beforePeriod(day,''),undefined);
 assert.deepEqual(planningMeals.periods,['Midi','Soir','Entrée','Dessert','Goûter']);
});

test('des coches mobiles conservées sont récupérées une fois, sans écraser un changement de Stock',()=>{
 const state=base(),following='2026-12-07';
 const current={...a,coordinatedIds:['besoin-coordonne']};
 const initial=courseWeekSelection(state,week);
 checks.setChecked(state,week,current,true);
 checks.setChecked(state,following,b,true);
 const journal={
  [week]:{before:initial,after:courseWeekSelection(state,week)},
  [following]:{before:{},after:courseWeekSelection(state,following)}
 };
 let saved=null;
 const storage={getItem:()=>saved,setItem:(_,value)=>{saved=value;}};
 const remote=base();remote.inventory.items[0].quantity=5;
 const rows=[...flatten(remote)].map(([key,payload])=>({path:JSON.parse(key),payload,revision:1,deleted:false}));
 const engine=new CloudEngine({storage,remote:{},storageKey:'mobile'});
 engine.initialize(rows);
 recoverCourseSelections(engine,journal);
 recoverCourseSelections(engine,journal);
 const copy=new CloudEngine({storage,remote:{},storageKey:'mobile'}),view=copy.view();
 assert.equal(view.inventory.items[0].quantity,5);
 assert.deepEqual(checkout.pending(view,week,[current]),[current]);
 assert.deepEqual(checkout.pending(view,following,[b]),[b]);
 assert.equal(view.shoppingExcluded[week]['besoin-coordonne'].by,a.identity);
 assert.equal(view.shoppingStockReceipts[week][a.identity].applied,false);
 assert.equal(copy.state.actions.length,1);
 const scratch={};
 applyCourseWeekSelection(scratch,week,journal[week].after);
 checks.setChecked(scratch,week,current,false);
 assert.equal(journal[week].after.shoppingCaddie[a.identity],true);
 assert.equal(scratch.shoppingExcluded[week]['besoin-coordonne'],undefined);
});

test('le cache accéléré conserve le format et les octets de la sauvegarde locale',()=>{
 const legacy='bazar-lzw-v1:'+String.fromCharCode(65,66,257,259,258);
 assert.equal(decodeCache(legacy),'ABABABABA');
 const raw=JSON.stringify({name:'Émincés 🍽️',history:'AB'.repeat(10000),items:Array.from({length:2000},(_,i)=>'recette '+i)});
 const packed=encodeCache(raw);
 assert.ok(packed.length<raw.length);
 assert.equal(decodeCache(packed),raw);
 assert.equal(decodeCache('{"texte":"ancien cache JSON"}'),'{"texte":"ancien cache JSON"}');
});

test('un premier affichage local permet de sauvegarder un achat avant la mise en cache du téléchargement',()=>{
 let saved=null;
 const storage={getItem:()=>saved,setItem:(_,value)=>{saved=value;}};
 const state=base(),rows=[...flatten(state)].map(([key,payload])=>({path:JSON.parse(key),payload,revision:1,deleted:false}));
 const engine=new CloudEngine({storage,remote:{},storageKey:'mobile'});
 engine.initialize(rows,{},undefined,{deferDownloadCache:true});
 assert.equal(saved,null);
 const before=engine.view(),edited=structuredClone(before);
 checks.setChecked(edited,week,a,true);
 checkout.validate(edited,week,[a],picked);
 engine.edit(before,edited,{page:'Courses'});
 assert.ok(saved);
 const reloaded=new CloudEngine({storage,remote:{},storageKey:'mobile'});
 assert.equal(reloaded.view().inventory.items[0].quantity,3);
 assert.equal(reloaded.view().shoppingStockReceipts[week].a.finalized,true);
 assert.ok(reloaded.pending().length>0);
});

test('une révision stable peut ignorer la copie et une modification reçue ou locale invalide ce raccourci',async()=>{
 const storage={getItem:()=>null,setItem(){}},snapshot=base(),seen=[];
 const records=(state,revision)=>[...flatten(state)].map(([key,payload])=>({path:JSON.parse(key),payload,revision,deleted:false}));
 let revision=1,rows=records(snapshot,revision),commits=0;
 const engine=new CloudEngine({storage,remote:{
  async read(known){seen.push(known);return known===revision?null:structuredClone(rows);},
  async commit(attempt){
   commits++;revision++;
   return {accepted:true,records:attempt.changes.map(c=>({path:c.path,value:c.value,deleted:c.deleted,revision}))};
  },
 }});
 engine.initialize(rows);
 await engine.flush();
 await engine.flush();
 assert.deepEqual(seen,[undefined,1]);
 const remote=structuredClone(snapshot);
 remote.inventory.items[0].quantity=5;
 rows=records(remote,++revision);
 await engine.flush();
 assert.equal(engine.view().inventory.items[0].quantity,5);
 const before=engine.view(),edited=structuredClone(before);
 edited.inventory.items[0].quantity=6;
 engine.edit(before,edited);
 await engine.flush();
 assert.equal(seen.at(-1),undefined);
 assert.equal(commits,1);
 assert.equal(engine.view().inventory.items[0].quantity,6);
 assert.equal(engine.pending().length,0);
});

test('caddie partiel dans la V1, sans modifier la ligne non cochée',()=>{
 const state=base();
 checks.setChecked(state,week,a,true);
 assert.equal(state.inventory.items[0].quantity,1);
 assert.equal(checkout.validate(state,week,[a,b],picked),1);
 assert.equal(state.inventory.items[0].quantity,3);
 assert.deepEqual(checkout.listed(state,week,[a,b]),[b]);
 assert.equal(checkout.validate(state,week,[a,b],picked),0);
 assert.equal(state.inventory.items[0].quantity,3);
});

test('achat hors catalogue et ancienne réception, aucun second crédit',()=>{
 const state=base();
 state.shoppingStockReceipts={[week]:{a:{applied:true,stockId:'a-stock',quantity:1}}};
 checks.setChecked(state,week,a,true);
 checks.setChecked(state,week,a,false);
 checks.setChecked(state,week,a,true);
 checks.setChecked(state,week,b,true);
 assert.throws(()=>checkout.validate(state,week,[a,b],{b:{tableId:'table',quantity:0,unit:'sachet'}}));
 assert.equal(state.shoppingStockReceipts[week].a.finalized,undefined);
 assert.equal(checkout.validate(state,week,[a,b],{b:{tableId:'table',quantity:2,unit:'sachet'}}),2);
 assert.equal(state.inventory.items[0].quantity,1);
 assert.equal(state.inventory.items[1].quantity,2);
 assert.deepEqual(checkout.listed(state,week,[a,b]),[]);
});

function recipeRows(state,ingredients,date=today){
 state.recipes=[{id:'r',name:'Repas',portions:2,ingredients}];
 state.plans={[date]:{midi:{recipeId:'r'}}};
 return needs.aggregate(needs.collect(state,week,'2026-12-06',tools,today),{tools,storeOf:()=> 'Autres',familyOf:()=> 'Autres'});
}
test('un menu modifié après achat ne fait acheter que le complément et conserve les reçus',()=>{
 const state=base(),dates=['2026-12-05','2026-12-06','2026-12-12'];
 state.shoppingCatalog=[{...official,id:'poivron',name:'Poivron',purchaseUnit:'pièce',store:'Lidl'}];
 state.inventory.items[0].catalogId='poivron';
 recipeRows(state,['3 poivrons']);
 state.recipes.push({id:'extra',name:'Autre repas',portions:6,ingredients:['3 poivrons']});
 const following='2026-12-07';
 const courses=(start=week,end=dates[1])=>stock.apply(state,needs.aggregate(needs.collect(state,start,end,tools,today),
  {tools,storeOf:()=> 'Lidl',familyOf:()=> 'Fruits et légumes'}),start,tools);
 const buy=(row,quantity,start=week)=>{
  checks.setChecked(state,start,row,true);
  assert.equal(checkout.validate(state,start,[row],{[row.identity]:{stockId:'a-stock',quantity,unit:'pièce'}}),1);
  assert.equal(checkout.validate(state,start,[row],{}),0);
 };
 let [row]=courses();
 assert.equal(row.purchase,2);
 const originalIdentity=row.identity;
 buy(row,3);
 const originalReceipt=structuredClone(state.shoppingStockReceipts[week][originalIdentity]);
 assert.deepEqual(courses(),[]);
 state.plans[dates[1]]={midi:{recipeId:'extra',portions:2}};
 assert.deepEqual(courses(),[]);
 state.plans[dates[1]].midi.portions=6;
 [row]=courses();
 assert.equal(row.required,6);
 assert.equal(row.purchase,2);
 assert.notEqual(row.identity,originalIdentity);
 const complementIdentity=row.identity;
 assert.equal(courses()[0].identity,complementIdentity);
 state.plans[dates[2]]=state.plans[dates[1]];
 delete state.plans[dates[1]];
 assert.deepEqual(courses(),[]);
 assert.deepEqual(courses(following,dates[2]),[]);
 state.plans[dates[2]].midi.portions=10;
 assert.equal(courses(following,dates[2])[0].purchase,1);
 delete state.plans[dates[2]];
 assert.deepEqual(courses(following,dates[2]),[]);
 assert.equal(Object.keys(state.shoppingStockReceipts[week]).length,1);
 state.plans[dates[1]]={midi:{recipeId:'extra',portions:6}};
 [row]=courses();
 assert.equal(row.identity,complementIdentity);
 buy(row,2);
 assert.deepEqual(courses(),[]);
 assert.equal(state.inventory.items[0].quantity,6);
 assert.deepEqual(state.shoppingStockReceipts[week][originalIdentity],originalReceipt);
 assert.equal(state.shoppingStockReceipts[week][complementIdentity].quantity,2);
 delete state.plans[dates[1]];
 assert.deepEqual(courses(),[]);
 assert.equal(Object.keys(state.shoppingStockReceipts[week]).length,2);
});

test('un reçu ancien en commun avec le Restock laisse passer un complément mesurable',()=>{
 const state=base();
 state.shoppingCatalog=[{...official,id:'poivron',name:'Poivron',purchaseUnit:'pièce',store:'Lidl'}];
 state.inventory.items[0].catalogId='poivron';
 state.inventory.items[0].quantity=2;
 const [row]=recipeRows(state,['3 poivrons']);
 state.shoppingStockReceipts={[week]:{restock:{applied:true,finalized:true,quantity:1,unit:'pièce',stockId:'a-stock',coordinatedIds:[row.identity]}}};
 state.shoppingExcluded={[week]:{[row.identity]:{reason:'purchased',by:'restock'}}};
 const snapshot=structuredClone(state);
 const [missing]=stock.apply(state,[row],week,tools);
 assert.equal(missing.purchase,1);
 assert.notEqual(missing.identity,row.identity);
 assert.deepEqual(state,snapshot);
 checks.setChecked(state,week,missing,true);
 assert.equal(checkout.validate(state,week,[missing],{[missing.identity]:{stockId:'a-stock',quantity:1,unit:'pièce'}}),1);
 assert.deepEqual(stock.apply(state,[row],week,tools),[]);
 assert.deepEqual(state.shoppingStockReceipts[week].restock,snapshot.shoppingStockReceipts[week].restock);
});
test('quantités de recette, repas passés et exclusions limités aux recettes',()=>{
 const state=base();
 state.manualShopping=[{key:'salt',text:'1 sachet de sel',shoppingWeek:week}];
 const groups=recipeRows(state,['1,5 poivron','3 Beurre','1 g de paprika','eau','sel et poivre','1 cuillère à café de crème']);
 const automatic=groups.filter(i=>!i.manual);
 assert.equal(automatic.length,3);
 assert.equal(automatic.find(i=>i.name==='Beurre').required,null);
 assert.equal(automatic.find(i=>i.name==='crème').required,5);
 assert.equal(stock.apply(state,automatic,week,tools).find(i=>i.name==='poivron').purchaseDisplay.quantity,1);
 assert.deepEqual(recipeRows(state,['3 tomates'],'2026-12-04').map(i=>i.key),['salt']);
});

test('le stock connu compatible peut couvrir un besoin sans imposer un magasin',()=>{
 const state=base();
 state.shoppingCatalog=[
  {...official,id:'inter',name:'Steaks hachés 20 % MG',store:'Intermarché',purchaseUnit:'boîte',purchasePack:{quantity:1,unit:'kg'}},
  {...official,id:'lidl',name:'Steaks hachés pur bœuf 20 % MG',store:'Lidl',purchaseUnit:'barquette',purchasePack:{quantity:1200,unit:'g'}}
 ];
 state.inventory.items=[
  {id:'i',name:state.shoppingCatalog[0].name,catalogId:'inter',quantity:1,unit:'boîte'},
  {id:'l',name:state.shoppingCatalog[1].name,catalogId:'lidl',quantity:1,unit:'barquette'}
 ];
 const groups=recipeRows(state,['1150 g de bœuf haché']);
 assert.deepEqual(stock.apply(state,groups,week,tools),[]);
 state.inventory.items[1].quantity=null;
 const [remaining]=stock.apply(state,groups,week,tools);
 assert.equal(remaining.stockRemainder,150);
 assert.equal(remaining.stockUncertain,true);
});

test('le stock hérité avec magasin et le conditionnement d’une référence vérifiée sont distingués',()=>{
 const state=base();
 const card={...official,id:'commercial-oil',name:'Huile d’olive vierge extra',aliases:"huile d’olive",store:'Intermarché',
  purchaseFormat:'1 L',purchaseUnit:'Bouteille',catalogueSection:'commercial'};
 state.shoppingCatalog=[card,{id:'old-oil',name:"Huile d'olive — Lidl",store:'Lidl'}];
 state.inventory.items=[{name:"Huile d'olive — Lidl",catalogId:'old-oil',quantity:1}];
 const rows=recipeRows(state,['1 c. à soupe d’huile d’olive']);
 const [unknown]=stock.apply(state,rows,week,tools);
 assert.equal(unknown.purchaseDisplay.quantity,null);
 assert.equal(unknown.purchaseDisplay.format,'1 L');
 assert.equal(unknown.stockUncertain,true);
 assert.match(unknown.courseNote,/en stock.*Lidl/);
 state.inventory.items[0].catalogId=card.id;
 assert.equal(stock.apply(state,rows,week,tools)[0].stockUncertain,true);
 state.inventory.items[0].unit='Bouteille';
 assert.deepEqual(stock.apply(state,rows,week,tools),[]);
 state.inventory.items[0].quantity=0;
 const [empty]=stock.apply(state,rows,week,tools);
 assert.deepEqual([empty.purchaseDisplay.quantity,empty.purchaseDisplay.unit,empty.purchaseDisplay.format],[1,'Bouteille','1 L']);
});
test('les besoins indéterminés sont conservés sans inventer de quantité d’achat',()=>{
 const state=base();state.inventory.items=[];
 const groups=recipeRows(state,['1 c. à soupe d’huile d’olive','huile d’olive']);
 state.shoppingCatalog=[{...official,id:'oil',name:'Huile d’olive',purchaseFormat:'1 L',purchaseUnit:'Bouteille',catalogueSection:'commercial',store:'Intermarché',family:'Épicerie salée'}];
 state.inventory.items=[{name:"Huile d'olive — Lidl",quantity:1,unit:''}];
 const result=stock.apply(state,groups,week,tools);
 assert.equal(result.length,2);
 const measured=result.find(item=>item.required===15),unmeasured=result.find(item=>item.required===null);
 assert.equal(unmeasured.reviewOnly,true);
 assert.equal(measured.reviewOnly,false);
 assert.equal(measured.purchaseNeedsInput,true);
 assert.equal(measured.purchase,null);
 assert.equal(measured.purchaseDisplay.format,'1 L');
 assert.equal(measured.purchaseFamily,'Épicerie salée');
});
test('une nouvelle fiche garde un besoin visible si le rendement en volume est inconnu',()=>{
 const state=base();state.inventory.items=[];
 const rows=recipeRows(state,['1 L de bouillon de bœuf','300 ml de bouillon préparé']);
 const get=()=>stock.apply(state,rows,week,tools);
 assert.equal(get().find(item=>item.required===1000).purchaseDisplay.quantity,1000);
 const card={...official,id:'broth',name:'Bouillon de bœuf',aliases:'bouillon préparé',store:'Intermarché',
  family:'Épicerie salée',purchaseUnit:'Boîte',purchaseFormat:'180 g – 18 cubes',purchasePack:{quantity:180,unit:'g'}};
 state.shoppingCatalog.push(card);
 let result=get();
 assert.equal(result.length,1);
 let [item]=result;
 assert.equal(item.reviewOnly,false);
 assert.deepEqual([item.purchaseEstimate,item.purchaseDisplay.quantity,item.catalogId,item.purchaseStore,item.purchaseFamily],
  [true,1,card.id,card.store,card.family]);
 assert.equal(item.uses.length,2);
 checks.setQuantity(state,week,item,3,tools,item.purchaseDisplay.unit);
 const edit=state.shoppingQuantities[week][item.identity];
 const updated=stock.apply(state,rows.map(row=>row.identity===item.identity?{...row,adjustment:edit}:row),week,tools);
 assert.equal(updated.length,1);
 assert.equal(updated[0].purchaseDisplay.quantity,3);
 assert.equal(updated[0].uses.length,2);
 checks.automatic(state,week,item);
 assert.equal(routing.convert(1,'Boîte','ml',card,null),null);
 assert.equal(routing.convert(1,'Boîte','cube',card,null),18);
 state.inventory.items=[{...stockRow,name:card.name,catalogId:card.id,quantity:1,unit:'Boîte'}];
 [item]=get();
 assert.deepEqual([item.reviewOnly,item.purchaseNeedsInput,item.purchaseDisplay.quantity],[false,true,null]);
 assert.match(item.courseNote,/à confirmer/);
 state.inventory.items[0].quantity=0;
 assert.equal(get()[0].purchaseDisplay.quantity,1);
 state.inventory.items[0].unit='ml';
 state.inventory.items[0].quantity=1300;
 assert.deepEqual(get(),[]);
 state.inventory.items=[];
 state.shoppingCatalog[0]={...card,purchaseUnit:'kg'};
 [item]=get();
 assert.deepEqual([item.reviewOnly,item.purchaseNeedsInput,item.purchaseDisplay.quantity],[false,true,null]);
});
test('les multipacks et portions utilisent leurs capacités documentées',()=>{
 const state=base();
 const milk={...official,id:'milk',name:'Lait X6',aliases:'lait',store:'Lidl',purchaseUnit:'Pack',purchaseFormat:'6 × 1 L'};
 state.shoppingCatalog=[milk];
 const row={...stockRow,name:milk.name,catalogId:milk.id,quantity:3,unit:'Paquet'};
 state.inventory.items=[row];
 assert.deepEqual(stock.apply(state,recipeRows(state,['300 ml de lait']),week,tools),[]);
 assert.equal(routing.convert(1,'Pack','ml',{...milk,purchaseFormat:'6 bouteilles de 1 L'},null),6000);
 const [need]=stock.apply(state,recipeRows(state,['17 L de lait','2 L de lait']),week,tools);
 assert.deepEqual([need.stockAvailable,need.stockRemainder,need.purchaseDisplay.quantity,need.purchaseDisplay.unit],[18000,1000,1,'packs']);
 milk.purchaseFormat='6 briques';
 const [unknown]=stock.apply(state,recipeRows(state,['300 ml de lait']),week,tools);
 assert.deepEqual([unknown.purchaseNeedsInput,unknown.purchaseDisplay.quantity],[true,null]);
 const cheese={...official,purchaseUnit:'Boîte',purchaseFormat:'32 portions – 512 g'};
 const snack={...official,purchaseUnit:'Paquet',purchaseFormat:'10 × 2 barres'};
 assert.equal(routing.convert(32,'portion','boîte',cheese,null),1);
 assert.equal(routing.convert(20,'barre','paquet',snack,null),1);
 assert.equal(routing.convert(1,'boîte','g',{...cheese,purchaseFormat:'400 g net – 240 g égoutté',purchasePack:{quantity:400,unit:'g'}},null),null);
 assert.equal(parser.parseIngredient('3 portions de fromage').unit,'portion');
 const [loose]=stock.apply(base(),recipeRows(base(),['2 cubes de bouillon inconnu']),week,tools);
 assert.deepEqual([loose.purchaseDisplay.quantity,loose.purchaseDisplay.unit],[2,'cube']);
});

test('le besoin de plusieurs repas est cumulé avant l’arrondi et suit les modifications du Catalogue',()=>{
 const state=base();
 const card={...official,id:'rice-new',name:'Riz thaï',store:'Lidl',family:'Épicerie salée',purchaseUnit:'Sachet',purchaseFormat:'500 g'};
 state.shoppingCatalog=[card];
 state.inventory.items=[{...stockRow,name:card.name,catalogId:card.id,quantity:1,unit:'Sachet',format:'500 g'}];
 state.recipes=[{id:'one',name:'Premier repas',ingredients:['600 g de riz thaï']},{id:'two',name:'Second repas',ingredients:['250 g de riz thaï']}];
 state.plans={'2026-12-05':{midi:{recipeId:'one'}},'2026-12-06':{soir:{recipeId:'two'}}};
 const rows=needs.aggregate(needs.collect(state,week,'2026-12-06',tools,today),{tools,storeOf:()=> 'Autres',familyOf:()=> 'Autres'});
 const buy=()=>stock.apply(state,rows,week,tools);
 let [item]=buy();
 assert.deepEqual([item.required,item.stockAvailable,item.stockRemainder,item.purchaseDisplay.quantity,item.uses.length],[850,500,350,1,2]);
 catalogue.saveCard(state,{...card,store:'Intermarché',purchaseFormat:'250 g',purchasePack:{quantity:250,unit:'g'}},card);
 [item]=buy();
 assert.deepEqual([item.stockAvailable,item.purchaseDisplay.quantity,item.purchaseDisplay.format,item.purchaseStore],[500,2,'250 g','Intermarché']);
 assert.equal(state.inventory.items[0].format,'500 g');
});

test('une recette qui compte des emballages exploite leur nombre et le conditionnement officiel',()=>{
 const state=base();state.inventory.items=[];
 const card={...official,id:'marinated',name:'Médaillons de volaille à l’espagnole',aliases:'volaille à l’espagnole',
  store:'Lidl',family:'Viandes',purchaseUnit:'Boîte',purchaseFormat:'500 g'};
 state.shoppingCatalog=[card];
 const rows=recipeRows(state,['2 boîtes de volaille marinée à l’Espagnol']);
 const get=()=>stock.apply(state,rows,week,tools);
 const [exact]=get();
 assert.deepEqual([exact.catalogId,exact.purchaseDisplay.quantity,exact.purchaseEstimate,exact.courseNote],[card.id,2,false,'']);
 card.purchaseUnit='Barquette';
 const [retail]=get();
 assert.deepEqual([retail.purchaseDisplay.quantity,retail.purchaseDisplay.unit,retail.purchaseEstimate,retail.reviewOnly],[2,'Barquette',true,false]);
 assert.match(retail.courseNote,/nombre d’emballages/);
 state.inventory.items=[{...stockRow,name:'Ancien libellé',catalogId:'old',commercialCatalogId:card.id,quantity:2,unit:''}];
 assert.equal(stock.unitOf(state.inventory.items[0],card),'Barquette');
 const descriptive={...state.inventory.items[0],name:card.name,format:'grand format'};
 assert.equal(stock.unitOf(descriptive,card),'Barquette');
 assert.equal(stock.unitOf({...descriptive,format:'250 g'},card),'');
 const [uncertain]=get();
 assert.equal(uncertain.purchaseNeedsInput,true);
 assert.match(uncertain.courseNote,/équivalence/);
});
test('un accompagnement ne sélectionne pas le plat complet qui le contient',()=>{
 const state=base();state.inventory.items=[];
 state.shoppingCatalog=[{...official,id:'meal',name:'Beignets de crevettes et sauce aigre-douce',
  aliases:'beignets crevettes, sauce aigre douce',purchaseUnit:'Barquette',purchaseFormat:'160 g – 8 pièces'}];
 const [sauce]=stock.apply(state,recipeRows(state,['2 c. à soupe de sauce aigre douce']),week,tools);
 assert.equal(sauce.catalogId,undefined);
 assert.deepEqual([sauce.purchaseDisplay.quantity,sauce.purchaseDisplay.unit],[30,'ml']);
 assert.equal(parser.parseIngredient('2 filets de poulet panés').dimension,'count');
});

test('Restock convertit une quantité mesurée avec le conditionnement de la référence',()=>{
 const state=base(),p={...official,id:'rice',name:'Riz rond',purchaseUnit:'paquet',purchaseFormat:'250 g',catalogueSection:'commercial',restock:{mode:'automatic',unit:'paquet',threshold:1,quantity:4}};
 state.shoppingCatalog=[p];
 state.inventory.items=[{id:'stock-r',name:'Riz rond',catalogId:'rice',quantity:2,unit:'250 g'}];
 assert.deepEqual(autoRestock.inspect(state,p),{quantity:2,unit:'paquet'});
 delete p.purchaseFormat;
 assert.equal(autoRestock.inspect(state,p).quantity,null);
 assert.equal(state.inventory.items[0].quantity,2);
});
test('une équivalence de stock contradictoire ne devient ni un achat ni un stock suffisant',()=>{
 const state=base();
 const rice={id:'rice',name:'Riz',aliases:'riz rond'};
 state.shoppingCatalog=[rice];
 state.inventory.items=[{name:'Riz rond',catalogId:'rice',quantity:3,unit:'paquet'},{name:'Riz Rond St Eloi',quantity:2,unit:'250 g',packSize:{quantity:500,unit:'g'}}];
 const rows=recipeRows(state,['770 g de riz']);
 const [item]=stock.apply(state,rows,week,tools);
 assert.equal(item.required,770);assert.equal(item.purchaseDisplay.quantity,null);
 assert.match(item.courseNote,/770 g/);assert.match(item.courseNote,/3 paquets/);
 state.inventory.items[0].packSize={quantity:500,unit:'g'};
 assert.deepEqual(stock.apply(state,rows,week,tools),[]);
});

test('le conditionnement commun donne deux sachets sans imposer une référence',()=>{
 const state=base();
 state.shoppingCatalog=['Allumettes','Steakhouse'].map(name=>({...official,id:name,name:'Frites au four '+name,purchaseUnit:'Sachet',purchaseFormat:'750 g',store:'Intermarché',family:'Surgelés'}));
 state.inventory.items=[];
 const [item]=stock.apply(state,recipeRows(state,['900 g de frites surgelées']),week,tools);
 assert.deepEqual([item.purchaseDisplay.quantity,item.purchaseDisplay.unit,item.purchaseDisplay.format],[2,'Sachet','750 g']);
 assert.equal(item.catalogId,undefined);
});

test('les assaisonnements se retirent des recettes, les achats manuels et épices fraîches sont conservés',()=>{
 const state=base();
 state.manualShopping=[{key:'manual',manual:true,text:'1 pot de paprika',shoppingWeek:week},
  {key:'restock',text:'1 bouteille d’eau',shoppingWeek:week,automaticRestock:{catalogId:'water'}}];
 const rows=recipeRows(state,['23 cl d’eau (1,5 volume)','eau 1,5 volume','1 verre d’eau','gros sel','sel et poivre',
  '1 g de curry','1 poignée de thym séché','mélange épices mexicaines','2 gousses d’ail','30 g de basilic frais']);
 assert.equal(rows.filter(row=>row.manual).length,2);
 assert.deepEqual(rows.filter(row=>!row.manual).map(row=>row.name),['ail','basilic frais']);
});

test('un synonyme hérité mène à la référence officielle et à son comptage de stock',()=>{
 const state=base();
 const card={...official,id:'current',name:'Sauce soja salée japonaise',store:'Lidl',purchaseFormat:'200 ml',purchaseUnit:'Flacon'};
 state.shoppingCatalog=[card,{id:'historic',name:'Sauce soja salée',aliases:'sauce soja',catalogueSection:'historical'},
  {...official,id:'sweet',name:'Sauce soja sucrée',purchaseUnit:'Bouteille',purchaseFormat:'300 ml'}];
 const count={name:card.name,catalogId:'historic',commercialCatalogId:card.id,quantity:1};
 state.inventory.items=[count];
 assert.deepEqual(stock.apply(state,recipeRows(state,['5 ml de sauce soja']),week,tools),[]);
 const [partial]=stock.apply(state,recipeRows(state,['250 ml de sauce soja']),week,tools);
 assert.deepEqual([partial.catalogId,partial.stockAvailable,partial.stockRemainder,partial.purchaseDisplay.quantity,partial.purchaseDisplay.unit],
  [card.id,200,50,1,'Flacon']);
 count.quantity=0;
 const [empty]=stock.apply(state,recipeRows(state,['5 ml de sauce soja']),week,tools);
 assert.equal(empty.catalogId,card.id);
 assert.equal(empty.purchaseDisplay.quantity,1);
 count.quantity=null;
 const [unknown]=stock.apply(state,recipeRows(state,['5 ml de sauce soja']),week,tools);
 assert.equal(unknown.stockUncertain,true);
 assert.equal(unknown.purchaseDisplay.quantity,null);
});

test('une association confirmée est mémorisée pour les variantes orthographiques sans changer la fiche commerciale',()=>{
 const state=base();state.inventory.items=[];
 const product={...official,id:'rice-chosen',name:'Riz rouge',purchaseUnit:'Sachet',purchaseFormat:'500 g'};
 state.shoppingCatalog=[product];
 const source={text:'250 g de grains de riz pour salade',uses:[{originalText:'250 g de grains de riz pour salade'}]};
 family.rememberIngredient(state,source,product.id);
 const later={text:'grain de riz pour salade',uses:[{originalText:'grain de riz pour salade'}]};
 assert.equal(family.rememberedIngredient(state,later,tools)?.id,product.id);
 assert.equal(product.aliases,undefined);
 family.rememberIngredient(state,source,null);
 assert.equal(family.rememberedIngredient(state,later,tools),null);
});
test('une quantité manquante ne duplique pas un achat mesuré et un ingrédient vide ne crée rien',()=>{
 const state=base();state.inventory.items=[];
 const product={...official,id:'sauce',name:'Sauce tomate',purchaseUnit:'Pot',purchaseFormat:'500 g',store:'Intermarché'};
 state.shoppingCatalog=[product];
 const result=stock.apply(state,recipeRows(state,['200 g de sauce tomate','sauce tomate','0']),week,tools);
 assert.equal(result.length,1);
 assert.equal(result[0].purchaseDisplay.quantity,1);
 assert.equal(result[0].uses.length,2);
 assert.match(result[0].courseNote,/dans la recette/);
});

test('deux formulations compatibles partagent une ligne de courses, même après la coche',()=>{
 const state=base();state.inventory.items=[];
 const rows=recipeRows(state,['1 oignon','3 oignons jaunes']);
 const [merged]=stock.apply(state,rows,week,tools);
 assert.equal(stock.apply(state,rows,week,tools).length,1);
 assert.equal(merged.purchase,4);
 checks.setChecked(state,week,merged,true);
 const [checked]=stock.apply(state,rows,week,tools);
 assert.equal(checked.identity,merged.identity);assert.equal(checked.purchase,4);
});

test('Recettes et Restock restent réunis dans le caddie et créditent le stock une fois',()=>{
 const state=base(),product={...official,id:'p',name:'Poivron',purchaseUnit:'pièce',store:'Lidl',restock:{mode:'automatic',threshold:1,quantity:2,unit:'pièce'}};
 state.shoppingCatalog=[product];state.inventory.items[0].catalogId='p';
 const automatic={...a,catalogId:'p',automaticRestock:{catalogId:'p'},purchaseDisplay:{quantity:2,unit:'pièce'}};
 const recipe={...b,catalogId:'p',uses:[{name:'Recette'}],purchaseDisplay:{quantity:4,unit:'pièce'}};
 const [combined]=routing.coordinate(state,[automatic,recipe],week,tools);
 assert.equal(combined.purchase,4);
 checks.setChecked(state,week,combined,true);
 const [checked]=routing.coordinate(state,[automatic,recipe],week,tools);
 assert.equal(checked.purchase,4);
 assert.equal(checkout.validate(state,week,[checked],{a:{stockId:'a-stock',quantity:4,unit:'pièce'}}),1);
 assert.equal(state.inventory.items[0].quantity,5);
 assert.deepEqual(checkout.listed(state,week,[automatic,recipe]),[]);
});

test('un pack de 6 L reste un seul pack dans la liste et à la réception',()=>{
 const state=base();
 const milk={...official,id:'milk',name:'Lait',purchaseUnit:'pack',purchasePack:catalogue.packSize('6 × 1 L')};
 state.shoppingCatalog=[milk];
 state.inventory.items=[{...stockRow,name:'Lait',catalogId:'milk',quantity:1,unit:'packs'}];
 assert.equal(routing.convert(4,'pack','packs',milk,state.inventory.items[0],tools),4);
 const [row]=stock.apply(state,recipeRows(state,['8 L de lait']),week,tools);
 assert.deepEqual([row.purchaseDisplay.quantity,row.purchaseDisplay.unit],[1,'pack']);
 checks.setChecked(state,week,row,true);
 checkout.validate(state,week,[row],{[row.identity]:{stockId:'a-stock',quantity:4,unit:'packs'}});
 assert.equal(state.inventory.items[0].quantity,5);
 assert.equal(state.inventory.items[0].unit,'packs');
});

test('l’import conserve références V1, rangements, quantités et préférences',()=>{
 const state=base();
 state.shoppingCatalog=[{id:'ancien',name:'Poivron',purchaseUnit:'pièce',store:'Lidl',restock:{mode:'manual'}}];
 state.inventory.items[0].catalogId='ancien';
 const all=JSON.parse(readFileSync(new URL('../catalogue-familial.json',import.meta.url)));
 const real=catalogue.plan(state,all);
 assert.ok(real.changes.length>=190);
 const products=[{id:'nouvel-id',name:'Poivron',format:'pièce',store:'Lidl',brand:'marque',aisle:'Fruits et légumes'}];
 const preview=catalogue.plan(state,products);
 catalogue.apply(state,preview);
 assert.equal(state.shoppingCatalog[0].id,'ancien');
 assert.equal(state.shoppingCatalog[0].sourceCatalogueId,'nouvel-id');
 assert.equal(state.shoppingCatalog[0].restock.mode,'manual');
 assert.deepEqual(state.inventory.items,[{...stockRow,catalogId:'ancien'}]);
 assert.equal(catalogue.plan(state,products).changes.length,0);
});

test('une fiche conserve son identifiant et son stock après enrichissement et retrait',()=>{
 const state=base();
 const previous={...official,id:'fiche',name:'Riz long',brand:'Marque',purchaseFormat:'500 g',purchaseUnit:'Paquet',store:'Lidl',catalogueReference:true,aliases:'riz'};
 state.shoppingCatalog=[previous];
 state.inventory.items[0]={...stockRow,catalogId:'fiche',quantity:3,unit:'Paquet',format:'500 g'};
 const before=structuredClone(state.inventory.items);
 const draft=catalogue.plan(state,[{...catalogue.excelRow(previous),pack:'750 g',aliases:'riz long blanc'}],{updateLinked:true});
 catalogue.apply(state,draft);
 const changed=state.shoppingCatalog[0];
 assert.equal(changed.id,'fiche');
 assert.equal(changed.purchasePack.quantity,750);
 assert.equal(routing.convert(3,'Paquet','g',changed,state.inventory.items[0]),1500);
 assert.equal(routing.convert(750,'g','Paquet',changed,state.inventory.items[0]),1.5);
 assert.equal(routing.convert(750,'g','Paquet',changed,null),1);
 assert.equal(catalogue.sameStockPackage(state.inventory.items[0],changed),false);
 assert.equal(catalogue.sameStockPackage(state.inventory.items[0],previous),true);
 assert.deepEqual(checkout.matches(state,{name:'Riz long',catalogId:'fiche',purchaseDisplay:{quantity:1,unit:'Paquet',format:'750 g'}}),[]);
 assert.throws(()=>catalogue.saveCard(state,{...previous,name:'édition périmée'},previous),/a changé/);
 catalogue.saveCard(state,{...changed,active:false},changed);
 assert.equal(family.productFor(state,state.inventory.items[0],tools).id,'fiche');
 assert.equal(family.productFor(state,{name:'Riz long'},tools),null);
 assert.deepEqual(state.inventory.items,before);
});

test('le rapprochement conserve les anciennes liaisons et ignore les variantes incompatibles',()=>{
 const d=base();
 d.shoppingCatalog=[
  {id:'commercial',name:'Lasagnes saumon',store:'Intermarché',purchaseFormat:'1 kg',purchaseUnit:'Boîte'},
  {id:'old',name:'Lasagnes au saumon',store:'Intermarché',restock:{mode:'automatic',threshold:1,quantity:2,unit:'Boîte'}},
  {id:'other',name:'Lasagnes au saumon 2 kg',store:'Intermarché',purchaseFormat:'2 kg'},
  {id:'home',name:'Compote maison'}
 ];
 d.inventory.items[0]={...stockRow,catalogId:'old',unit:'Boîte',format:'1 kg'};
 d.inventory.items.push({...stockRow,id:'unlinked',catalogId:'home'});
 const source={kind:'bazar-catalogue-reconciliation',version:1,commercial:[{id:'commercial',name:'Lasagnes saumon'}],historical:[
  {id:'old',name:'Lasagnes au saumon'},{id:'other',name:'Lasagnes au saumon 2 kg'},{id:'home',name:'Compote maison',supplementary:true}
 ]};
 const report=reconciliation.apply(d,source);
 assert.equal(report.merged,1);assert.equal(report.household,1);assert.equal(report.links,1);
 assert.equal(d.inventory.items[0].catalogId,'old');
 assert.equal(d.inventory.items[0].commercialCatalogId,'commercial');
 assert.equal(d.inventory.items[0].quantity,stockRow.quantity);
 assert.equal(d.shoppingCatalog[1].restock.quantity,2);
 assert.equal(d.shoppingCatalog[0].aliases,'Lasagnes au saumon');
 assert.equal(d.shoppingCatalog[2].commercialEquivalentId,undefined);
 const after=structuredClone(d);reconciliation.apply(d,source);assert.deepEqual(d,after);
});
test('une fiche manuelle incomplète est sélectionnable sans attirer une autre préparation',()=>{
 const d=base();
 const old={id:'old-fish',name:'Croquettes de saumon',store:'Lidl',catalogueSection:'historical'};
 const imported={id:'saved-fish',name:'Croques saumon',store:'Lidl',catalogueOrigin:'manuel',catalogueReference:true};
 d.shoppingCatalog=[old,imported];
 assert.deepEqual(d.shoppingCatalog.filter(catalogue.selectable),[imported]);
 assert.deepEqual(family.matchingIngredientProducts(d,{text:'Croques saumon'},tools),[imported]);
 assert.deepEqual(family.matchingIngredientProducts(d,{text:old.name},tools),[]);
 assert.equal(reconciliation.planHistorical(d).links.length,0);
 const newCard={...imported,id:'new-fish',name:'Croques truite'};
 catalogue.saveCard(d,newCard);
 assert.equal(family.officialReference(d,newCard.id).catalogueSection,'commercial');
 assert.equal(family.routeFor(d,{catalogId:newCard.id},tools).store,'Lidl');
});

test('les suggestions excluent les archives et une sélection reste liée dans le Caddie et les recettes',()=>{
 const d=base();
 const card={...official,id:'lid',name:'Croques saumon',store:'Lidl',purchaseUnit:'Pièce'};
 const other={...card,id:'int',store:'Intermarché'};
 const historical={...card,id:'old',name:'Croquettes de saumon',catalogueSection:'historical'};
 d.shoppingCatalog=[card,other,historical,{...card,id:'deleted',active:false}];
 assert.deepEqual(catalogue.suggestions(d,'croq').map(p=>p.id),[card.id,other.id]);
 d.shoppingCatalog.push({...official,id:'raclette',name:'Raclette',aliases:'Tranches de fromage à raclette'},
  {...official,id:'onion',name:'Oignons',brand:'Fro'});
 assert.deepEqual(catalogue.suggestions(d,'fro',8,{includeBrand:false}).map(p=>p.id),['raclette']);
 assert.deepEqual(catalogue.suggestions(d,'fromage à racl',8,{includeBrand:false}).map(p=>p.id),['raclette']);
 const manual={oneOff:true,manual:true,key:'achat',name:card.name,catalogId:other.id,purchase:2};
 d.shops={achat:'Lidl'};
 assert.equal(checkout.productOf(d,manual),other);
 assert.equal(family.routeFor(d,manual,tools).store,'Lidl');
 assert.equal(checkout.productOf(d,{...manual,catalogId:undefined}),null);
 const ingredient='2 pièces de Croques saumon';
 associations.put(d,'r',ingredient,'recipe',{kind:'association',target:{type:'catalog',id:other.id}},tools);
 other.name='Nouveau libellé';
 const [need]=stock.apply(d,recipeRows(d,[ingredient]),week,tools);
 assert.deepEqual([need.catalogId,need.purchaseDisplay.quantity,need.purchaseStore],[other.id,2,'Intermarché']);
});

test('le rapprochement automatique conserve les identifiants, les formats distincts et les comptages',()=>{
 const d=base(),restock={mode:'automatic',threshold:1,quantity:2,unit:'barquette'};
 const target={...official,id:'poulet',name:'Émincés de filet de poulet',aliases:'Émincés de poulet',store:'Lidl',purchaseFormat:'500 g',purchaseUnit:'Barquette'};
 const old={id:'poulet-ancien',name:'Emincé de poulet-500g',store:'Lidl',catalogueSection:'historical',purchaseFormat:'500 g',purchaseUnit:'Barquette',restock};
 const other={...old,id:'autre',name:'Émincés de filet de poulet',purchaseFormat:'2 x 250 g',restock:undefined};
 d.shoppingCatalog=[target,old,other];
 d.inventory.items=[{...stockRow,catalogId:old.id,format:'500 g',unit:'Barquette',quantity:1}];
 const receipts=d.shoppingStockReceipts={archive:{item:{stockId:stockRow.id,applied:true}}};
 const plan=reconciliation.applyHistorical(d);
 assert.equal(plan.links.length,1);
 assert.equal(old.commercialEquivalentId,target.id);
 assert.equal(other.commercialEquivalentId,undefined);
 assert.equal(family.officialReference(d,old.id),target);
 assert.deepEqual(d.inventory.items[0],{...stockRow,catalogId:old.id,commercialCatalogId:target.id,format:'500 g',unit:'Barquette',quantity:1});
 assert.equal(old.restock,restock);
 assert.equal(d.shoppingStockReceipts,receipts);
 assert.equal(reconciliation.planHistorical(d).links.length,0);
});

test('un achat confirmé reste clos malgré un changement de rayon, uniquement pour son achat et sa semaine',()=>{
 const d=base(),old='["manual:ref:12","Lidl","Ancien rayon"]',current='["manual:ref:12","Lidl","Nouveau rayon"]';
 const previous={...a,manual:true,identity:current},next={...previous,identity:'["manual:ref:13","Lidl","Nouveau rayon"]'};
 d.shoppingStockReceipts={[week]:{[old]:{applied:true,stockId:'stock',finalized:true,coordinatedIds:['repas-1']}}};
 d.shoppingCaddie={[week]:{[current]:true,[next.identity]:true}};
 assert.deepEqual(checkout.pending(d,week,[previous,next]),[next]);
 assert.equal(checkout.settled(d,week,{identity:'repas-1'}),true);
 assert.equal(checkout.settled(d,'2026-12-07',previous),false);
 delete d.shoppingStockReceipts[week][old].finalized;
 assert.equal(checkout.settled(d,week,previous,week),false);
 assert.equal(checkout.settled(d,week,previous,'2026-12-07'),true);
 assert.equal(checkout.settled(d,week,next,'2026-12-07'),false);
});
test('deux appareils et une réponse perdue ne créditent qu’un achat dans le modèle de synchronisation V1',async()=>{
 const snapshot=base();
 checks.setChecked(snapshot,week,a,true);
 const rows=new Map([...flatten(snapshot)].map(([k,payload])=>[k,{path:JSON.parse(k),payload,revision:1,deleted:false}]));
 let revision=1,lose=true;
 const requests=new Map();
 const remote={read:async()=>structuredClone([...rows.values()]),commit:async attempt=>{
  if(requests.has(attempt.id))return requests.get(attempt.id);
  if(attempt.changes.some(change=>(rows.get(JSON.stringify(change.path))?.revision||0)!==change.expected))return {accepted:false};
  const records=attempt.changes.map(change=>{
   const r={path:change.path,value:change.value,revision:++revision,deleted:change.deleted};
   rows.set(JSON.stringify(change.path),{path:r.path,payload:r.value,revision:r.revision,deleted:r.deleted});return r;
  });
  const result={accepted:true,records};requests.set(attempt.id,result);
  if(lose){lose=false;throw Error('réponse perdue');}
  return result;
 }};
 const storage={getItem:()=>null,setItem(){}};
 const engines=[new CloudEngine({storage,remote}),new CloudEngine({storage,remote})];
 for(const engine of engines){
  engine.initialize(await remote.read());
  const before=engine.view(),edited=structuredClone(before);
  checkout.validate(edited,week,[a,b],picked);
  engine.edit(before,edited,{page:'Courses'});
 }
 await assert.rejects(engines[0].flush(),/réponse perdue/);
 await engines[1].flush();
 await engines[0].flush();
 const state=inflate(new Map([...rows].filter(([,r])=>!r.deleted).map(([k,r])=>[k,r.payload])));
 assert.equal(state.inventory.items[0].quantity,3);
 assert.equal(requests.size,1);
 assert.deepEqual(checkout.listed(state,week,[a,b]),[b]);
 assert.ok(engines.every(engine=>!engine.state.actions?.length));
 const stale=new CloudEngine({storage,remote});
 stale.initialize([...flatten(snapshot)].map(([k,payload])=>({path:JSON.parse(k),payload,revision:1,deleted:false})));
 const before=stale.view(),edit=structuredClone(before);
 checkout.validate(edit,week,[a,b],{a:{...picked.a,quantity:4}});
 stale.edit(before,edit,{page:'Courses'});
 await stale.flush();
 assert.equal(stale.checkoutConflict(),true);
 assert.throws(()=>stale.resolve('local'),/achat ou son stock/);
});

test('les formats vendus au poids ou au volume ne multiplient pas les mesures ni les réceptions',()=>{
 const state=base();
 const loose={...official,id:'loose',name:'Aubergines',purchaseUnit:'Au kilo',purchaseFormat:'1 kg',store:'Lidl'};
 const liquid={...official,id:'liquid',name:'Liquide test',purchaseUnit:'litre',purchaseFormat:'1 L'};
 const bag={...official,id:'bag',name:'Farine',purchaseUnit:'sachet',purchaseFormat:'500 g'};
 for(const [product,amount,from,to,expected] of [
  [loose,900,'g','kg',.9],[loose,900,'g','Au kilo',.9],[loose,.9,'kg','g',900],
  [loose,900000,'mg','grammes',900],[liquid,35,'cl','L',.35],[liquid,.35,'L','ml',350],
  [bag,1,'sachet','kg',.5],[bag,250,'g','sachet',.5],[bag,30,'ml','g',null]
 ])assert.equal(routing.convert(amount,from,to,product,null,tools),expected,`${from} → ${to}`);
 state.shoppingCatalog=[loose];
 state.inventory.items=[{...stockRow,name:'Aubergines',catalogId:'loose',quantity:200,unit:'g'}];
 const [row]=stock.apply(state,recipeRows(state,['900 g Aubergine']),week,tools);
 assert.equal(row.purchaseDisplay.quantity,.7);
 assert.deepEqual(checkout.defaults(state,row,state.inventory.items[0]),{quantity:700,unit:'g'});
 const oldReceipt={applied:true,finalized:true,quantity:1,unit:'kg',stockId:'historique'};
 state.shoppingStockReceipts={'2026-11-23':{historique:structuredClone(oldReceipt)}};
 checks.setChecked(state,week,row,true);
 assert.equal(checkout.validate(state,week,[row],{[row.identity]:{stockId:'a-stock',quantity:700,unit:'g'}}),1);
 assert.equal(state.inventory.items[0].quantity,900);
 assert.equal(state.shoppingStockReceipts[week][row.identity].quantity,700);
 assert.deepEqual(state.shoppingStockReceipts['2026-11-23'].historique,oldReceipt);
 assert.equal(checkout.validate(state,week,[row],{}),0);
});

test('une Pause cuisine réutilisée le midi et le soir ne produit aucun besoin',()=>{
 const state=base();
 const normal=recipeRows(state,['3 tomates']);
 const recipeId='pause-familiale';
 state.recipes.push({id:recipeId,name:'Soirée libre',freeMeal:true,pauseCuisine:true,portions:4,ingredients:['2 poivrons']});
 const date='2026-12-06';
 state.plans[date]={midi:{recipeId},soir:{recipeId}};
 const rows=needs.aggregate(needs.collect(state,week,date,tools,today),{tools,storeOf:()=> 'Autres',familyOf:()=> 'Autres'});
 assert.deepEqual(rows,normal);
});

test('un achat Restock coché passe au lundi dans le caddie et ne crédite le stock qu’à sa validation',()=>{
 const state=base(),next='2026-12-07',later='2026-12-14';
 const card={...official,id:'coffee',name:'Café caramel',store:'Intermarché',purchaseUnit:'Paquet',
  restock:{mode:'automatic',threshold:0,quantity:2,unit:'Paquet'}};
 state.shoppingCatalog=[card];
 state.inventory.items=[{...stockRow,name:card.name,catalogId:card.id,quantity:0,unit:'Paquet'}];
 const key='automatic-restock:coffee:1',identity=JSON.stringify(['manual:'+key,'Intermarché','Restock']);
 const source={key,catalogId:card.id,shoppingWeek:week,automaticRestock:{catalogId:card.id,cycle:1}};
 const item={...source,identity,name:card.name,manual:true,unit:'Paquet',sourceKeys:[key]};
 state.manualShopping=[source];
 state.automaticRestock={[card.id]:{key,identity,week,cycle:1,armed:true,adopted:false}};
 const row=wk=>({...item,purchaseDisplay:{quantity:state.shoppingQuantities?.[wk]?.[identity]?.quantity??2,unit:'Paquet'}});
 const api={items:wk=>source.shoppingWeek===wk?checkout.listed(state,wk,[row(wk)]):[],
  quantity:(wk,item,quantity,unit)=>checks.setQuantity(state,wk,item,quantity,tools,unit)};
 checks.setQuantity(state,week,item,3,tools,'Paquet');
 checks.setChecked(state,week,{...item,coordinatedIds:['repas-ancien']},true);
 assert.equal(autoRestock.reconcile(state,next,api),true);
 assert.equal(autoRestock.reconcile(state,next,api),false);
 assert.deepEqual(state.manualShopping.map(x=>x.shoppingWeek),[next]);
 assert.equal(state.shoppingCaddie[week][identity],undefined);
 assert.equal(state.shoppingStockReceipts[week][identity],undefined);
 assert.equal(state.shoppingQuantities[week][identity],undefined);
 assert.equal(state.shoppingCaddie[next][identity],true);
 assert.ok(!state.shoppingStockReceipts[next][identity].coordinatedIds);
 assert.equal(state.shoppingQuantities[next][identity].quantity,3);
 assert.equal(state.shoppingQuantities[next][identity].stockPurchaseOverride,true);
 assert.equal(state.inventory.items[0].quantity,0);
 const choices={[identity]:{stockId:'a-stock',quantity:3,unit:'Paquet'}};
 assert.equal(checkout.validate(state,next,[row(next)],choices),1);
 assert.equal(checkout.validate(state,next,[row(next)],choices),0);
 autoRestock.reconcile(state,later,api);
 assert.ok(!state.manualShopping.some(x=>x.shoppingWeek===later));
 assert.equal(state.inventory.items[0].quantity,3);
 assert.equal(state.shoppingStockReceipts[next][identity].quantity,3);
});

test('un ingrédient compté utilise le contenu de la barquette et le Stock réellement compatible',()=>{
 const d=base();d.inventory.items=[];
 const nems={...official,id:'nems',name:'Nems au poulet',aliases:'Nem poulet',store:'Intermarché',family:'Traiteur',purchaseUnit:'Barquette',purchaseFormat:'4 pièces'};
 d.shoppingCatalog=[nems];
 const rows=recipeRows(d,['12 Nem (poulet)']);
 const [empty]=stock.apply(d,rows,week,tools);
 assert.deepEqual([empty.required,empty.unit,empty.purchaseDisplay.quantity,empty.purchaseDisplay.unit,empty.purchaseDisplay.format],
  [12,'pièce',3,'barquettes','4 pièces']);
 d.inventory.items=[{...stockRow,catalogId:nems.id,name:nems.name,quantity:1,unit:'Barquette'}];
 const [withStock]=stock.apply(d,rows,week,tools);
 assert.deepEqual([withStock.stockAvailable,withStock.purchaseDisplay.quantity,withStock.purchaseStore],[4,2,'Intermarché']);
 d.shoppingCatalog=[];d.inventory.items=[];
 const [withoutCard]=stock.apply(d,rows,week,tools);
 assert.deepEqual([withoutCard.purchaseDisplay.quantity,withoutCard.purchaseDisplay.unit],[12,'pièce']);
});

test('les cuillères rases donnent une estimation avec une déduction prudente du stock',()=>{
 const d=base();
 d.inventory.items=[{...stockRow,quantity:1,unit:'kg',name:'Farine'}];
 const rows=recipeRows(d,['2 cuillères à soupe de farine']);
 assert.deepEqual(stock.apply(d,rows,week,tools),[]);
 d.inventory.items[0].quantity=.001;
 const [estimated]=stock.apply(d,rows,week,tools);
 assert.deepEqual([estimated.purchaseDisplay.quantity,estimated.purchaseDisplay.unit],[15.2,'g']);
 assert.equal(estimated.culinaryEstimateNotes.length,1);
 assert.equal(d.inventory.items[0].quantity,.001);
 d.inventory.items[0].quantity=1;
 const [notSpoons]=stock.apply(d,recipeRows(d,['30 ml de farine']),week,tools);
 assert.equal(notSpoons.purchaseDisplay.quantity,null);
});

test('le stock déduit les légumes comptés et les gousses deviennent une estimation en têtes',()=>{
 const d=base();
 d.inventory.items=[{...stockRow,quantity:1,unit:'pièce',name:'Oignon jaune'}];
 const rows=recipeRows(d,['2 oignons','3 gousses d’ail']);
 const get=()=>stock.apply(d,rows,week,tools);
 const [onion,garlic]=get();
 assert.deepEqual([onion.purchaseDisplay.quantity,onion.purchaseDisplay.unit],[1,'pièce']);
 assert.deepEqual([garlic.purchaseDisplay.quantity,garlic.purchaseDisplay.unit,garlic.freshRoute.store],[1,'pièce','Lidl']);
 assert.deepEqual([garlic.required,garlic.unit,garlic.culinaryEstimateNotes.length],[3,'gousse',1]);
 d.inventory.items[0].unit='';
 const [unknown]=get();
 assert.equal(unknown.purchaseDisplay.quantity,null);
 assert.equal(unknown.required,2);
});

test('une indication de découpe permet de classer un ingrédient sans inventer sa quantité',()=>{
 const d=base();
 const results=stock.apply(d,recipeRows(d,['Quartiers Citron jaune','Quartiers de pommes']),week,tools);
 assert.equal(results.length,2);
 for(const row of results){
  assert.equal(row.freshRoute.store,'Lidl');
  assert.equal(row.freshRoute.family,'Fruits et légumes');
  assert.equal(row.purchaseDisplay.quantity,null);
 }
 const cut=parser.ingredientAlternatives('2 quartiers de citron jaune')[0];
 assert.deepEqual([cut.head,cut.quantity,cut.unit],['citron jaune',2,'quartier']);
});

test('les fractions de fruits donnent des pièces et déduisent le Stock avant arrondi',()=>{
 const d=base();
 const get=(...lines)=>stock.apply(d,recipeRows(d,lines),week,tools);
 const [lemon]=get('6 quartiers de citron jaune');
 assert.deepEqual([lemon.purchaseDisplay.quantity,lemon.purchaseDisplay.unit,lemon.freshRoute.store],[2,'pièce','Lidl']);
 d.inventory.items=[{...stockRow,name:'Citron jaune',unit:'pièce',quantity:1}];
 assert.equal(get('6 quartiers de citron jaune')[0].purchaseDisplay.quantity,1);
 d.inventory.items[0].quantity=2;
 assert.deepEqual(get('6 quartiers de citron jaune'),[]);
 const [apple]=get('un demi-avocat','3 quartiers d’avocat');
 assert.deepEqual([apple.unroundedPurchase,apple.purchaseDisplay.quantity],[1.25,2]);
 const [slices]=get('3 rondelles de carotte');
 assert.deepEqual([slices.required,slices.unit,slices.purchaseDisplay.quantity,slices.purchaseNeedsInput],[3,'rondelle',null,true]);
 const pack={...official,id:'pack-citrons',name:'Citron jaune',store:'Lidl',purchaseUnit:'Sachet',purchaseFormat:'4 pièces'};
 assert.equal(routing.convert(17,'quartiers','sachet',pack,null,tools,pack.name),17/16);
 assert.equal(routing.convert(1,'pièce','quartier',null,{unit:'quartier'},tools,'Citron jaune'),4);
 assert.equal(routing.convert(3,'gousse','boîte',{...official,name:'Ail',purchaseUnit:'Boîte',purchaseFormat:'12 gousses'},null,tools,'Ail'),.25);
 assert.deepEqual(checkout.defaults(d,lemon,{...stockRow,name:'Citron jaune',unit:'quartier',quantity:4}),{unit:'quartier',quantity:8});
});

test('les conversions précises et les choix confirmés passent avant un repère culinaire',()=>{
 const d=base();
 const card={...official,id:'ail',name:'Ail',purchaseUnit:'Boîte',purchaseFormat:'12 gousses',store:'Lidl',family:'Fruits et légumes'};
 d.shoppingCatalog=[card];
 const line='12 gousses d’ail';
 const memory={kind:'association',target:{type:'catalog',id:card.id},from:{quantity:6,unit:'gousse'},to:{quantity:1,unit:'Boîte'}};
 associations.put(d,'recette',line,'habitual',memory,tools);
 const get=()=>stock.apply(d,recipeRows(d,[line]),week,tools)[0];
 assert.deepEqual([get().purchaseDisplay.quantity,get().culinaryEstimateNotes.length],[1,0]);
 card.purchaseFormat='';
 assert.deepEqual([get().purchaseDisplay.quantity,get().culinaryEstimateNotes.length],[2,0]);
 assert.deepEqual(associations.find(d,'recette',line,tools).rule,memory);
});

test('les mesures nouvelles et les raccourcis Jow gardent leurs proportions',()=>{
 for(const [line,quantity,unit] of [['1 càc de moutarde',5,'cuillère à cafe'],['2 càs de farine',30,'cuillère à soupe'],
  ['1,5 douzaine d’œufs',18,'pièce'],['une demi-douzaine d’œufs',6,'pièce'],['un quart de litre de lait',250,'litre'],
  ['½ tomate',.5,''],['2 cuillères à soupe bombées de farine',null,'cuillère à soupe']]){
  const parsed=parser.parseIngredient(line);
  assert.deepEqual([parsed.quantity,parsed.unit],[quantity,unit],line);
 }
 const d=base();
 const [hand]=stock.apply(d,recipeRows(d,['2 poignées de mâche']),week,tools);
 assert.deepEqual([hand.purchaseDisplay.quantity,hand.purchaseDisplay.unit,hand.culinaryEstimateNotes.length],[50,'g',1]);
 const card={...official,id:'mache',name:'Mâche',purchaseUnit:'Barquette',purchaseFormat:'100 g',store:'Lidl',family:'Fruits et légumes'};
 d.shoppingCatalog=[card];
 const [packed]=stock.apply(d,recipeRows(d,['5 poignées de mâche']),week,tools);
 assert.deepEqual([packed.purchaseDisplay.quantity,packed.purchaseDisplay.unit,packed.culinaryEstimateNotes.length],[2,'Barquette',1]);
 const [dried]=stock.apply(d,recipeRows(d,['2 poignées d’épinards surgelés']),week,tools);
 assert.deepEqual([dried.purchaseDisplay.quantity,dried.culinaryEstimateNotes.length],[null,0]);
});

test('un ancien Restock en pièces ne devient pas arbitrairement un achat en paquets',()=>{
 const d=base(),p={...official,id:'cheese',name:'Gouda',purchaseUnit:'Paquet',purchaseFormat:'200 g',store:'Intermarché',
  restock:{mode:'automatic',threshold:2,quantity:4,unit:'pièce'}};
 d.shoppingCatalog=[p];
 d.inventory.items=[{...stockRow,name:p.name,catalogId:p.id,quantity:2,unit:'pièce'}];
 assert.equal(autoRestock.purchaseSettings(p,p),null);
 assert.equal(autoRestock.inspect(d,p).incompatible,true);
 assert.equal(d.inventory.items[0].quantity,2);
 assert.equal(d.inventory.items[0].unit,'pièce');
 const documented={...p,purchaseFormat:'200 g – 2 pièces'};
 assert.deepEqual(autoRestock.purchaseSettings(documented,documented),{quantity:2,unit:'paquets'});
});

test('une équivalence et une association confirmées partagent une mémoire et remplacent les anciens choix',()=>{
 const d=base();
 const first={...official,id:'premier',name:'Crème de céleri',purchaseUnit:'Pot',purchaseFormat:'250 g'};
 const target={...official,id:'nouveau',name:'Crème de panais',purchaseUnit:'Barquette',purchaseFormat:'250 g'};
 d.shoppingCatalog=[first,target];
 const source='250 ml de velours de panais violet',variant='125 mL de Velours de panais violet';
 d.shoppingIngredientProducts={[associations.signature(source,tools)]:first.id};
 assert.equal(associations.find(d,'ancienne',variant,tools).rule.target.id,first.id);
 const confirmed={kind:'association',target:{type:'catalog',id:target.id},from:{quantity:250,unit:'ml'},to:{quantity:1,unit:'Barquette'}};
 associations.put(d,'nouvelle',source,'habitual',confirmed,tools);
 const use=associations.apply(d,'autre',variant,125,'ml',tools);
 assert.deepEqual([use.targetKey,use.quantity,use.unit,use.purchaseCount],['catalog:nouveau',.5,'Barquette',null]);
 assert.deepEqual(Object.keys(d.ingredientReplacements.habitual),[associations.signature(source,tools)]);
 family.rememberIngredient(d,{text:variant,uses:[{originalText:variant}]},target.id);
 assert.deepEqual(associations.find(d,'autre',variant,tools).rule,confirmed);
 associations.put(d,'exception',variant,'recipe',{disabled:true},tools);
 assert.equal(associations.apply(d,'exception',variant,125,'ml',tools),null);
 associations.remove(d,'nouvelle',source,'habitual',tools);
 assert.equal(associations.apply(d,'autre',variant,125,'ml',tools),null);
 assert.equal(family.rememberedIngredient(d,{text:variant,uses:[{originalText:variant}]},tools),null);
});

test('une fiche comptée révèle une quantité existante sans inventer un conditionnement absent',()=>{
 const d=base();d.inventory.items=[];
 const recipeText='2 kakis fumés';
 const initial=recipeRows(d,[recipeText]);
 assert.equal(initial[0].required,null);
 const card={...official,id:'kaki',name:'Kaki fumé nature',aliases:'kakis fumés',purchaseUnit:'Pièce',purchaseFormat:'',store:'Lidl'};
 d.shoppingCatalog=[card];
 const [need]=stock.apply(d,recipeRows(d,[recipeText]),week,tools);
 assert.deepEqual([need.required,need.purchaseDisplay.quantity,need.purchaseDisplay.unit,need.purchaseDisplay.format],[2,2,'pièce','']);
});

test('une quantité confirmée dans les Courses suit les portions, le Catalogue et le Stock',()=>{
 const state=base(),text='Blinis grand',date='2026-12-05';
 state.recipes=[{id:'meal',name:'Assiette saumon & blinis',portions:2,ingredients:[text]}];
 state.plans={[date]:{midi:{recipeId:'meal',portions:4}}};
 state.shoppingCatalog=[{...official,id:'blini',name:'Blinis de froment',purchaseUnit:'Paquet',purchaseFormat:'4 pièces',store:'Lidl'}];
 state.inventory.items=[{id:'blini-stock',name:'Blinis de froment',quantity:1,unit:'Paquet',catalogId:'blini'}];
 associations.put(state,'meal',text,'recipe',{kind:'measurement',measurement:{quantity:3,unit:'pièce'}},tools);
 associations.put(state,'meal',text,'habitual',{kind:'association',target:{type:'catalog',id:'blini'}},tools);
 const reloaded=inflate(flatten(state));
 const rows=needs.aggregate(needs.collect(reloaded,week,date,tools,today),{tools,storeOf:()=> 'Lidl',familyOf:()=> 'Traiteur'});
 assert.equal(rows[0].required,6);
 assert.equal(rows[0].uses[0].quantityMissing,false);
 assert.equal(rows[0].replacementTarget,'catalog:blini');
 const [line]=stock.apply(reloaded,rows,week,tools);
 assert.deepEqual([line.stockAvailable,line.stockRemainder,line.purchaseDisplay.quantity],[4,2,1]);
 assert.deepEqual(reloaded.recipes[0].ingredients,[text]);
 assert.equal(reloaded.inventory.items[0].quantity,1);
});

test('fait maison reste propre à la recette et cumule le rendement confirmé sans besoin en double',()=>{
 const state=base(),text='Blinis grand',date='2026-12-05';
 state.recipes=[
  {id:'meal',name:'Assiette saumon & blinis',portions:2,ingredients:[text,'100 g de farine']},
  {id:'home',name:'Blinis maison',portions:4,ingredients:['300 g de farine','120 ml de lait']},
  {id:'other',name:'Autre assiette',portions:2,ingredients:[text]}
 ];
 state.plans={[date]:{midi:{recipeId:'meal',portions:4},soir:{recipeId:'other'}}};
 const read=()=>needs.aggregate(needs.collect(state,week,date,tools,today),{tools,storeOf:()=> 'Autres',familyOf:()=> 'Épicerie'});
 associations.put(state,'meal',text,'recipe',{kind:'home'},tools);
 assert.deepEqual(read().find(row=>row.text===text).uses.map(use=>use.recipeId),['other']);
 assert.equal(read().find(row=>row.name==='farine').required,200);
 assert.equal(associations.canLinkHome(state,'meal','home',tools),true);
 associations.put(state,'meal',text,'recipe',{kind:'home',measurement:{quantity:3,unit:'pièce'},
  homeRecipe:{recipeId:'home',quantity:12,unit:'pièce'}},tools);
 assert.equal(read().find(row=>row.name==='farine').required,350);
 assert.equal(read().find(row=>row.name==='lait').required,60);
 assert.deepEqual(state.recipes[0].ingredients,[text,'100 g de farine']);
 assert.equal(associations.canLinkHome(state,'home','meal',tools),false);
 state.recipes.splice(1,1);
 const lines=read();
 assert.match(lines.find(row=>row.uses.some(use=>use.recipeId==='meal'&&use.originalText===text)).replacementIssue,/recette maison/);
 assert.equal(stock.apply(state,lines,week,tools).find(row=>row.uses.some(use=>use.homeIssue)).purchaseDisplay.quantity,null);
});

test('un emballage unique et son contenu inversés dans le Catalogue restent utilisables au seuil de Restock',()=>{
 const formats=[
  {wrapper:'paquet',content:'1 kg',stockUnit:'kg',recorded:'1 kg'},
  {wrapper:'bouteille',content:'750 ml',stockUnit:'75 cl',recorded:'75 cl'},
  {wrapper:'barquette',content:'2 × 250 g',stockUnit:'500 g',recorded:'0,5 kg',selling:'barquettes'}
 ];
 for(const {wrapper,content,stockUnit,recorded,selling=wrapper} of formats){
  const state=base(),p={...official,id:'product',name:'Produit',store:'Lidl',family:'Épicerie',
   purchaseUnit:content,purchaseFormat:'1 '+wrapper,restock:{mode:'automatic',threshold:1,quantity:5,unit:recorded}};
  state.shoppingCatalog=[p];
  state.inventory.items=[{id:'row',name:'Produit',catalogId:p.id,quantity:1,unit:stockUnit}];
  const initial=structuredClone(state);
  assert.equal(catalogue.stockUnit(p),selling);
  assert.equal(catalogue.commercialFields(p).purchaseFormat,content);
  assert.deepEqual(autoRestock.inspect(state,p),{quantity:1,unit:selling});
  assert.deepEqual(autoRestock.purchaseSettings(p,p),{quantity:5,unit:selling});
  assert.equal(autoRestock.packageUnit(recorded,p),selling);
  assert.equal(autoRestock.packageUnit('1 '+wrapper,p),wrapper);
  const orders=[];
  const api={
   items:w=>(state.manualShopping||[]).filter(row=>row.shoppingWeek===w).map(row=>({...row,identity:row.key})),
   quantity:(_,row,quantity,unit)=>orders.push({id:row.catalogId,quantity,unit})
  };
  assert.equal(autoRestock.reconcile(state,week,api),true);
  assert.equal(autoRestock.reconcile(state,week,api),false);
  assert.deepEqual(orders,[{id:p.id,quantity:5,unit:selling}]);
  assert.deepEqual(state.inventory,initial.inventory);
  assert.deepEqual(state.shoppingCatalog,initial.shoppingCatalog);
  state.inventory.items[0].stockCountReview=true;
  assert.equal(autoRestock.inspect(state,p).quantity,null);
  delete state.inventory.items[0].stockCountReview;
  p.purchaseFormat='2 '+wrapper+'s';
  assert.equal(catalogue.commercialFields(p).purchaseUnit,content);
 }
});

test('les achats ponctuels ouverts sont reportés sans réactiver les anciens caddies ni créditer le Stock',()=>{
 const state=base(),old='2026-12-07',next='2026-12-14',later='2026-12-21';
 state.inventory.items=[{...stockRow,name:'Fromage frais',quantity:1,unit:'pot'}];
 const source=(key,name,wk=old,oneOff=true)=>({key,text:name,shoppingWeek:wk,oneOff});
 const phil=source('phil','Fromage frais'),loose=source('loose','Bocaux'),removed=source('removed','Olives'),
  bought=source('bought','Pommes'),archive=source('archive','Ancien caddie',week),future=source('future','Futur',later),
  legacy=source('legacy','Autre circuit',old,false);
 state.manualShopping=[phil,loose,removed,bought,archive,future,legacy];
 const row=entry=>({...entry,manual:true,name:entry.text,unit:'pot',identity:JSON.stringify(['manual:'+entry.key,'Autres','Achats ponctuels']),
  sourceKeys:[entry.key],purchaseDisplay:{quantity:state.shoppingQuantities?.[entry.shoppingWeek]?.[JSON.stringify(['manual:'+entry.key,'Autres','Achats ponctuels'])]?.quantity??1,unit:'pot'}});
 const api={items:wk=>checkout.listed(state,wk,state.manualShopping.filter(s=>s.shoppingWeek===wk).map(row),next),
  quantity:(wk,item,quantity,unit)=>checks.setQuantity(state,wk,item,quantity,tools,unit)};
 checks.setQuantity(state,old,row(phil),3,tools,'pot');
 checks.setQuantity(state,old,row(loose),2,tools,'pot');
 checks.setChecked(state,old,row(phil),true);
 checks.setChecked(state,week,row(archive),true);
 checks.exclude(state,old,row(removed));
 state.shoppingStockReceipts[old][row(bought).identity]={applied:true,finalized:true};
 state.shoppingWeeklyDestinations={[old]:{[row(phil).identity]:{store:'Intermarché',family:'Crèmerie'}}};
 assert.equal(autoRestock.reconcile(state,next,api),true);
 assert.equal(autoRestock.reconcile(state,next,api),false);
 assert.deepEqual(api.items(next).map(i=>i.key),['phil','loose']);
 assert.deepEqual(api.items(next).map(i=>i.purchaseDisplay.quantity),[3,2]);
 assert.deepEqual(checkout.pending(state,next,api.items(next)).map(i=>i.key),['phil']);
 assert.deepEqual(state.shoppingWeeklyDestinations[next][row(phil).identity],{store:'Intermarché',family:'Crèmerie'});
 assert.equal(state.shoppingQuantities[old][row(loose).identity],undefined);
 assert.equal(state.inventory.items[0].quantity,1);
 const choices={[row(phil).identity]:{stockId:'a-stock',quantity:3,unit:'pot'}};
 assert.equal(checkout.validate(state,next,api.items(next),choices),1);
 assert.equal(checkout.validate(state,next,api.items(next),choices),0);
 assert.equal(autoRestock.reconcile(state,later,api),true);
 assert.equal(autoRestock.reconcile(state,later,api),false);
 assert.deepEqual(api.items(later).map(i=>i.key),['loose','future']);
 assert.equal(state.inventory.items[0].quantity,4);
 assert.equal(archive.shoppingWeek,week);
 assert.equal(legacy.shoppingWeek,old);
});

test('la recherche du Stock conserve les lieux et comptages, avec le nom et les synonymes du Catalogue',()=>{
 const d=base(),p={...official,id:'rice-new',name:'Riz long complet',aliases:'riz familial',purchaseUnit:'Paquet',purchaseFormat:'1 kg'};
 d.shoppingCatalog=[p];
 d.inventory.items=[
  {...stockRow,id:'present',name:'Ancien libellé',catalogId:p.id,quantity:3,unit:'Paquet'},
  {...stockRow,id:'zero',name:p.name,catalogId:p.id,quantity:0,unit:'Paquet'},
  {...stockRow,id:'not-counted',name:p.name,catalogId:p.id,quantity:null,unit:'Paquet'}
 ];
 const options={cardOf:row=>family.officialStock(d,row),placeOf:row=>row.tableId};
 const before=structuredClone(d);
 const results=globalThis.BazarStockRooms.search(d,'riz fam',options);
 assert.deepEqual(results.map(r=>[r.name,r.count.quantity,r.count.unit,r.place]),[
  [p.name,3,'Paquet','table'],[p.name,0,'Paquet','table'],[p.name,null,'Paquet','table']
 ]);
 assert.ok(results[1].count.confirmed);
 assert.ok(!results[2].count.confirmed);
 assert.deepEqual(d,before);
});

test('un achat depuis un rangement reste lié à son comptage et utilise le Catalogue après rattachement',()=>{
 const d=base(),p={...official,id:'tomato',name:'Sauce tomate',purchaseUnit:'Pot',purchaseFormat:'400 g'};
 d.shoppingCatalog=[p];
 const one={manual:true,oneOff:true,stockRowId:'free-target',name:'Sauce tomate'};
 d.inventory.items=[
  {...stockRow,id:'other',name:one.name,unit:'pot'},
  {...stockRow,id:'free-target',name:one.name,unit:'pot'}
 ];
 assert.deepEqual(checkout.matches(d,one).map(row=>row.id),['free-target']);
 d.inventory.items[1].catalogId=p.id;
 assert.equal(family.officialPurchase(d,one),p);
 assert.deepEqual(checkout.matches(d,one).map(row=>row.id),['free-target']);
 catalogue.setStockCount(d.inventory.items[1],2,p);
 assert.equal(d.inventory.items[1].format,undefined);
 assert.deepEqual(d.inventory.items[1].packSize,{quantity:400,unit:'g'});
 assert.equal(stock.countDetails(d.inventory.items[1],p).confirmed,true);
});

test('un identifiant historique partagé ne mélange plus un ingrédient avec un autre produit',()=>{
 const links=require('../stock-commercial-links.js');
 const d=base();
 const legacy={id:'legacy',name:'Muscade',catalogueSection:'household'};
 const puree={...official,id:'puree',name:'Purée à la muscade',aliases:'Muscade',purchaseUnit:'Boîte',purchaseFormat:'400 g'};
 d.shoppingCatalog=[legacy,puree];
 d.inventory.items=[
  {...stockRow,id:'muscade',catalogId:legacy.id,name:legacy.name,unit:'pot'},
  {...stockRow,id:'puree',catalogId:legacy.id,commercialCatalogId:puree.id,name:puree.name,unit:'boîte'}
 ];
 const result=links.canonicalize(d);
 assert.equal(legacy.commercialEquivalentId,undefined);
 assert.deepEqual(result.changes,[{id:'puree',from:legacy.id,to:puree.id}]);
 assert.equal(family.officialReference(d,legacy.id),null);
 assert.equal(family.officialStock(d,d.inventory.items[0]),null);
 assert.equal(family.officialStock(d,d.inventory.items[1]),puree);
 assert.deepEqual(links.canonicalize(d),{changes:[],redirects:[]});
});

test('la référence commerciale identifie un ancien libellé et un format incertain reste à vérifier',()=>{
 const links=require('../stock-commercial-links.js');
 const d=base();
 const reference={...official,id:'beans',name:'Haricots blancs 400 g',store:'Intermarché',commercialReference:'3600000000001',purchaseUnit:'Boîte',purchaseFormat:'400 g'};
 const large={...reference,id:'beans-large',name:'Haricots blancs 800 g',commercialReference:'3600000000002',purchaseFormat:'800 g'};
 d.shoppingCatalog=[reference,large];
 d.inventory.items=[
  {...stockRow,id:'unknown-label',name:'Ancien libellé',commercialReference:reference.commercialReference,quantity:0,unit:'boîte'},
  {...stockRow,id:'unknown-size',name:'Haricots blancs',quantity:2,unit:'boîte'}
 ];
 const plan=links.linkPlan(d);
 assert.deepEqual(plan.links.map(({row,target})=>[row.id,target.id]),[['unknown-label',reference.id]]);
 assert.deepEqual(plan.pending[0].choices.map(card=>card.id),[reference.id,large.id]);
 assert.equal(d.inventory.items[0].quantity,0);
 assert.equal(d.inventory.items[1].quantity,2);
});

test('l’activation Stock vérifie les doublons et préserve le comptage saisi depuis la préparation',()=>{
 const d=base();
 d.inventory.items[0].name='Bocal de céleri';
 d.inventory.items[0].quantity=5;
 const product={id:'celeri',name:'Bocal de céleri',catalogueOrigin:'manuel',catalogueSection:'commercial',catalogueReference:true,active:true};
 const change={kind:'bazar-commercial-activation',version:2,additions:[product],records:[
  {group:'stock',id:stockRow.id,fields:[{key:'catalogId',after:product.id}]}
 ]};
 const competing={...official,id:'other',name:'Céleri au naturel',aliases:'Bocal de céleri',purchaseFormat:'300 g'};
 d.shoppingCatalog=[competing];
 const baseline=structuredClone(d);
 assert.throws(()=>catalogue.applyActivation(d,change),/Actualise le rapprochement/);
 assert.deepEqual(d,baseline);
 d.shoppingCatalog=[];
 assert.equal(catalogue.applyActivation(d,change),2);
 assert.equal(d.inventory.items[0].quantity,5);
 assert.equal(d.inventory.items[0].catalogId,product.id);
 assert.equal(catalogue.applyActivation(d,change),0);
 assert.throws(()=>catalogue.applyActivation(d,{...change,records:[{group:'stock',id:stockRow.id,fields:[{key:'quantity',before:5,after:9}]}]}),/Champ d’activation inattendu/);
});

test('la fiche recette indique la même disponibilité que les Courses, avec le conditionnement officiel',()=>{
 const d=base(),product={...official,id:'sauce',name:'Sauce tomate cuisinée',aliases:'Sauce famille',purchaseUnit:'Pot',purchaseFormat:'200 g'};
 d.shoppingCatalog=[product];
 d.inventory.items=[{...stockRow,catalogId:product.id,name:'Sauce maison ancien nom',quantity:2,unit:'pot'}];
 const recipe={id:'preview',name:'Plat familial',ingredients:['300 g de Sauce famille','200 g de Sauce famille'],portions:4};
 d.recipes=[recipe];
 const snapshot=structuredClone(d);
 assert.deepEqual(stock.recipeAvailability(d,recipe,tools),[false,false]);
 assert.deepEqual(d,snapshot);
 d.inventory.items[0].quantity=3;
 assert.deepEqual(stock.recipeAvailability(d,recipe,tools),[true,true]);
 d.inventory.items[0].stockCountReview='Ancien comptage à confirmer.';
 assert.deepEqual(stock.recipeAvailability(d,recipe,tools),[false,false]);
});

test('la recherche produit classe les noms exacts avant les variantes et tolère les petites fautes',()=>{
 const d=base();
 const sauce={...official,id:'sauce',name:'Sauce Arrabbiata',aliases:'Sauce piquante, coulis épicé'};
 const peppers={...official,id:'pepper',name:'Poivrons rouges'};
 const leeks={...official,id:'leek',name:'Poireau'};
 const milk={...official,id:'milk',name:'Lait'};
 const chocolate={...official,id:'chocolate',name:'Chocolat au lait'};
 const archive={...sauce,id:'archive',active:false};
 d.shoppingCatalog=[chocolate,sauce,peppers,leeks,milk,archive];
 assert.equal(catalogue.suggestions(d,'lait')[0].id,'milk');
 for(const [query,id] of [['arabiata','sauce'],['rabb sauce','sauce'],['epice COUL','sauce'],
  ['rouge poivron','pepper'],['poireaux','leek'],['sauec rabb','sauce']]){
  assert.equal(catalogue.suggestions(d,query)[0]?.id,id,query);
 }
 assert.deepEqual(catalogue.suggestions(d,'arabiata').map(p=>p.id),['sauce']);
 assert.deepEqual(catalogue.suggestions(d,'xyzabc'),[]);
 d.inventory.items=[{...stockRow,name:'Sauce pimentée',catalogId:'sauce'}];
 const before=structuredClone(d);
 const results=BazarStockRooms.search(d,'arabiata',{cardOf:row=>family.officialStock(d,row),placeOf:row=>row.tableId});
 assert.equal(results[0]?.name,sauce.name);
 assert.deepEqual(d,before);
});

test('le Restock migre uniquement un réglage historique compatible et respecte une décision commerciale manuelle',()=>{
 const d=base(),old={id:'legacy',name:'Ancien nom',catalogueSection:'historical',commercialEquivalentId:'official',
  restock:{mode:'automatic',threshold:0,quantity:2,unit:'Paquet',enabled:false}};
 const card={...official,id:'official',name:'Produit',store:'Lidl',purchaseUnit:'Paquet'};
 d.shoppingCatalog=[old,card];
 d.inventory.items=[{...stockRow,catalogId:old.id,quantity:0,unit:'Paquet'}];
 const api={items:w=>(d.manualShopping||[]).filter(row=>row.shoppingWeek===w).map(row=>({...row,identity:row.key})),quantity:()=>{}};
 const before=structuredClone(d.inventory);
 card.restock={mode:'manual',threshold:0,quantity:4,unit:'Paquet'};
 const historical=structuredClone(old.restock);
 assert.equal(autoRestock.reconcile(d,week,api),true);
 assert.equal(d.manualShopping,undefined);
 assert.equal(card.restock.quantity,4);
 assert.equal(old.restock,undefined);
 assert.deepEqual(old.restockArchive,[historical]);
 delete card.restock;
 old.restock=structuredClone(historical);
 const conflict={...old,id:'other',restock:{...historical,quantity:6}};
 d.shoppingCatalog.push(conflict);
 assert.equal(autoRestock.reconcile(d,week,api),false);
 assert.equal(card.restock,undefined);
 d.shoppingCatalog.pop();
 assert.equal(autoRestock.reconcile(d,week,api),true);
 assert.deepEqual(card.restock,{mode:'automatic',threshold:0,quantity:2,unit:'Paquet'});
 assert.deepEqual(d.inventory,before);
 assert.equal(d.manualShopping.length,1);
 assert.equal(d.manualShopping[0].catalogId,card.id);
 assert.equal(old.restock,undefined);
 assert.equal(autoRestock.reconcile(d,week,api),false);
});

test('à zéro le Restock crée un seul achat par cycle et le caddie crédite le Stock une seule fois',()=>{
 const d=base(),card={...official,id:'brioche',name:'Brioche',store:'Lidl',purchaseUnit:'Paquet',
  restock:{mode:'automatic',threshold:0,quantity:2,unit:'Paquet'}};
 d.shoppingCatalog=[card];
 const stockItem={...stockRow,catalogId:card.id,quantity:0,unit:'Paquet'};
 d.inventory.items=[stockItem];
 const row=source=>{
  const identity=JSON.stringify(['manual:'+source.key,'Lidl','Restock']);
  return {...source,identity,manual:true,name:card.name,unit:'Paquet',sourceKeys:[source.key],
   purchaseDisplay:{quantity:d.shoppingQuantities?.[week]?.[identity]?.quantity??2,unit:'Paquet'}};
 };
 const api={items:w=>checkout.listed(d,w,(d.manualShopping||[]).filter(r=>r.shoppingWeek===w).map(row)),
  quantity:(w,item,n,u)=>checks.setQuantity(d,w,item,n,tools,u)};
 assert.equal(autoRestock.reconcile(d,week,api),true);
 const [first]=api.items(week);
 assert.equal(first.purchaseDisplay.quantity,2);
 assert.equal(checkout.pending(d,week,[first]).length,0);
 checks.setChecked(d,week,first,true);
 assert.equal(autoRestock.reconcile(d,week,api),false);
 assert.equal(d.manualShopping.length,1);
 assert.equal(stockItem.quantity,0);
 const choices={[first.identity]:{stockId:stockItem.id,quantity:2,unit:'Paquet'}};
 assert.equal(checkout.validate(d,week,[first],choices),1);
 assert.equal(checkout.validate(d,week,[first],choices),0);
 assert.equal(stockItem.quantity,2);
 assert.equal(autoRestock.reconcile(d,week,api),true);
 assert.equal(api.items(week).length,0);
 stockItem.quantity=0;
 assert.equal(autoRestock.reconcile(d,week,api),true);
 const [second]=api.items(week);
 assert.notEqual(second.identity,first.identity);
 assert.equal(checkout.pending(d,week,[second]).length,0);
 assert.equal(autoRestock.reconcile(d,week,api),false);
});

test('un achat historique déjà coché garde sa commande après consolidation du Restock',()=>{
 const d=base(),next='2026-12-07';
 const current={...official,id:'official',name:'Café',store:'Intermarché',purchaseUnit:'Paquet'};
 const old={id:'legacy',name:'Ancien café',catalogueSection:'historical',commercialEquivalentId:current.id,
  restock:{mode:'automatic',threshold:0,quantity:2,unit:'Paquet'}};
 d.shoppingCatalog=[old,current];
 d.inventory.items=[{...stockRow,catalogId:old.id,quantity:0,unit:'Paquet'}];
 const key='automatic-restock:legacy:1',identity=JSON.stringify(['manual:'+key,'Intermarché','Restock']);
 const source={key,catalogId:old.id,shoppingWeek:week,automaticRestock:{catalogId:old.id,cycle:1}};
 d.manualShopping=[source];
 d.automaticRestock={[old.id]:{key,identity,week,cycle:1,armed:false,adopted:false}};
 const row={...source,identity,manual:true,name:current.name,unit:'Paquet',sourceKeys:[key],purchaseDisplay:{quantity:2,unit:'Paquet'}};
 const api={items:w=>source.shoppingWeek===w?checkout.listed(d,w,[row]):[],
  quantity:(w,item,n,u)=>checks.setQuantity(d,w,item,n,tools,u)};
 checks.setChecked(d,week,row,true);
 assert.equal(autoRestock.reconcile(d,next,api),true);
 assert.equal(autoRestock.reconcile(d,next,api),false);
 assert.equal(current.restock.mode,'automatic');
 assert.equal(old.restock,undefined);
 assert.equal(d.manualShopping.length,1);
 assert.equal(d.shoppingCaddie[next][identity],true);
 assert.equal(d.inventory.items[0].quantity,0);
 const choices={[identity]:{stockId:'a-stock',quantity:2,unit:'Paquet'}};
 assert.equal(checkout.validate(d,next,[row],choices),1);
 assert.equal(checkout.validate(d,next,[row],choices),0);
 assert.equal(d.inventory.items[0].quantity,2);
});

test('une écriture rapide du Stock persiste le comptage et refuse une base modifiée',()=>{
 const d=base();
 d.inventory.items[0].quantity=4;
 const rows=[...flatten(d)].map(([key,payload])=>({path:JSON.parse(key),payload,revision:1,deleted:false}));
 let saved=null,blocked=false;
 const storage={getItem:()=>saved,setItem:(_,value)=>{if(blocked)throw Error('Espace plein');saved=value;}};
 const engine=new CloudEngine({storage,remote:{},storageKey:'stock-clic'});
 engine.initialize(rows);
 const before=structuredClone(d.inventory.items[0]),after={...before,quantity:5};
 assert.equal(engine.editStockCount(before,after),true);
 assert.equal(engine.editStockCount(before,{...before,quantity:1}),false);
 blocked=true;
 assert.throws(()=>engine.editStockCount(after,{...after,quantity:6}),/Espace plein/);
 const restored=new CloudEngine({storage,remote:{},storageKey:'stock-clic'}).view();
 assert.deepEqual(restored.inventory.items,[after]);
 assert.deepEqual(restored.recipes,d.recipes);
 assert.deepEqual(restored.familyShopping,d.familyShopping);
});

test('une sauvegarde ciblée du Stock préserve les préférences locales et refuse un conflit',()=>{
 const d=base(),rows=[...flatten(d)].map(([key,payload])=>({path:JSON.parse(key),payload,revision:1,deleted:false}));
 const values=new Map();
 const storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 const engine=new CloudEngine({storage,storageKey:'targeted-stock',remote:{},displayStorage:storage});
 engine.initialize(rows);
 const before=engine.view(),after=structuredClone(before);
 after.visualPreferences={stockRoomTables:{view:{locationId:'kitchen'}}};
 after.inventory.items[0].quantity=5;
 after.manualShopping=[{key:'one-off-test',text:'Poivron',shoppingWeek:week}];
 assert.equal(engine.editStockFields(before,after),true);
 assert.equal(engine.editStockFields(before,{...after,inventory:{...after.inventory,items:[{...after.inventory.items[0],quantity:7}]}}),null);
 assert.equal(engine.editStockFields(after,{...after,recipes:[{id:'another'}]}),null);
 const reloaded=new CloudEngine({storage,storageKey:'targeted-stock',remote:{},displayStorage:storage}).view();
 assert.deepEqual(reloaded.inventory,after.inventory);
 assert.deepEqual(reloaded.manualShopping,after.manualShopping);
 assert.deepEqual(reloaded.visualPreferences,after.visualPreferences);
 assert.deepEqual(reloaded.recipes,d.recipes);
 assert.equal(engine.editStockFields(reloaded,{...reloaded,profile:'Maman'}),false);
});

test('les écritures rapides réutilisent les références du cache sans conserver une valeur périmée',async()=>{
 const {createStockCacheEncoder,decodeFamilyCache}=await import('../cloud/family-cache.mjs');
 const encode=createStockCacheEncoder();
 const path=['inventory','items','@id:a-stock'],key=JSON.stringify(path),old={kind:'item',index:0,value:{...stockRow,quantity:1}};
 const remote=[{path,payload:old,revision:1,deleted:false}];
 const state={rows:remote,want:[[key,old]],local:{}};
 const read=value=>JSON.parse(decodeFamilyCache(encode(value)));
 assert.deepEqual(read(state),state);
 const nextEntry=[key,{...old,value:{...old.value,quantity:4}}],next={...state,want:[nextEntry]};
 assert.deepEqual(read(next),next);
 assert.deepEqual(read(next),next);
 const received={...next,rows:[{...remote[0],payload:nextEntry[1],revision:2}]};
 assert.deepEqual(read(received),received);
});
