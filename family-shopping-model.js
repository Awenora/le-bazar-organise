(function(root){'use strict';
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/œ/g,'oe').replace(/[’‘]/g,"'").toLowerCase().replace(/\s+/g,' ').trim();
const productKey=s=>norm(s).replace(/(\d)[,](\d)/g,'$1.$2').replace(/[\s()'’\-]+/g,'');
// Strip preparation, intended use, packaging and shop labels, not product varieties.
function ingredientName(text,tools=root.BazarStockTools){
 const parsed=tools?.parseIngredient?.(text);
 return norm(parsed?.normalized||text)
  .replace(/\s+[–—-]\s+(?:lidl|intermarche|carrefour|auchan|leclerc|aldi|super u)$/,'')
  .replace(/[\s–—(-]+\d+(?:[,.]\d+)?\s*(?:kg|g|ml|cl|l)\s*\)?$/,'')
  .replace(/^(?:emince|hache|rape|tranche|filet|blanc)(?:e|es|s)?\s+(?:de\s+|d')/,'')
  .replace(/\s+(?:emince|hache|rape|tranche)(?:e|es|s)?$/,'')
  .replace(/\s+(?:pour (?:la |le |les |l')?.+|grain(?:s)? (?:fin|moyen|gros)s?|moyen|gateau|dejeuner|ptit dej)$/,'')
  .trim();
}
function recipeIngredient(item,tools){
 return ingredientName(item.name||item.text,tools);
}
const currentProduct=p=>root.BazarCatalogueFamille.selectable(p);
function inheritedCatalogueNames(d,catalogue,byId){
 const links=new Map();
 const remember=(id,card)=>{
  if(!id||!currentProduct(card)||currentProduct(byId.get(id)))return;
  if(!links.has(id))links.set(id,new Set());
  links.get(id).add(card.id);
 };
 for(const owner of catalogue)if(owner.commercialEquivalentId)remember(owner.id,byId.get(owner.commercialEquivalentId));
 for(const [id,entry] of stockOwnerLinks(d))if(!entry.unresolved&&entry.cards.size===1)remember(id,entry.cards.values().next().value);
 return [...links].flatMap(([id,targets])=>{
  const owner=byId.get(id);
  return owner&&owner.active!==false&&targets.size===1?[{target:[...targets][0],names:[owner.name,...String(owner.aliases||'').split(/[,;\n]/)]}]:[];
 });
}
function matchingIngredientProducts(d,item,tools){
 const commercial=root.BazarCommercialCourses;
 if(commercial){
  const scope=productReadIndex(d),catalogue=d.shoppingCatalog||[];
  const byId=scope?.ids||new Map(catalogue.map(product=>[product.id,product]));
  const build=()=>commercial.index(catalogue,inheritedCatalogueNames(d,catalogue,byId));
  const index=scope?(scope.commercial??=build()):build();
  const names=[...new Set((item.uses||[]).map(use=>use.ingredientName||use.originalText||use.text).filter(Boolean))];
  if(!names.length)names.push(item.text||item.name||'');
  const matches=names.map(name=>commercial.candidates(name,index));
  return matches[0].filter(product=>matches.every(options=>options.some(option=>option.id===product.id))).map(product=>byId.get(product.id));
 }
 const key=recipeIngredient(item,tools);
 if(!key)return [];
 const scope=productReadIndex(d);
 if(!scope)return (d.shoppingCatalog||[]).filter(p=>currentProduct(p)&&ingredientKeys(p,tools).has(key));
 const parser=tools?.parseIngredient;
 if(!scope.ingredients.has(parser)){
  const byIngredient=new Map();
  for(const product of d.shoppingCatalog||[]){
   if(!currentProduct(product))continue;
   for(const name of ingredientKeys(product,tools)){
    if(!byIngredient.has(name))byIngredient.set(name,[]);
    byIngredient.get(name).push(product);
   }
  }
  scope.ingredients.set(parser,byIngredient);
 }
 return scope.ingredients.get(parser).get(key)||[];
}
function ingredientKeys(product,tools){
 return new Set([product.name,...String(product.aliases||'').split(',')]
  .filter(Boolean).map(name=>ingredientName(name,tools)).filter(Boolean));
}
function ingredientChoiceTexts(item){
 return [...(item.texts||[]),...(item.uses||[]).map(use=>use.originalText||use.text),item.text,item.name].filter(Boolean);
}
function rememberIngredient(d,item,id){
 const product=officialReference(d,id),model=root.BazarIngredientReplacements,tools=root.BazarStockTools;
 for(const text of ingredientChoiceTexts(item)){
  if(!model.signature(text,tools))continue;
  const previous=model.habitualRule(d,text,tools);
  const target={type:'catalog',id:product?.id};
  const effective=previous?.target?.type==='catalog'&&officialReference(d,previous.target.id);
  const rule=!product?{disabled:true}:effective?.id===product.id&&previous.kind!=='catalog-choice'?{...previous,target}:
   {kind:'catalog-choice',target};
  model.put(d,null,text,'habitual',rule,tools);
 }
 invalidateProductReadCache();
}
function rememberedIngredient(d,item,tools=root.BazarStockTools){
 const model=root.BazarIngredientReplacements;
 const entries=ingredientChoiceTexts(item).map(text=>model?.habitualRule(d,text,tools)).filter(Boolean);
 if(!entries.length||entries.some(rule=>rule.disabled||rule.kind!=='catalog-choice'))return null;
 const matches=new Map(),candidates=entries.some(rule=>rule.legacy)?matchingIngredientProducts(d,item,tools):[];
 for(const rule of entries){
  const card=officialReference(d,rule.target?.id);
  if(card&&(!rule.legacy||!candidates.length||candidates.some(p=>p.id===card.id)))matches.set(card.id,card);
 }
 return matches.size===1?[...matches.values()][0]:null;
}
function hasIngredientChoice(d,item,tools){
 return !!(item.replacementTarget||item.replacementIssue||item.habitualProduct&&officialReference(d,item.habitualProduct.id)||
  item.catalogId&&officialReference(d,item.catalogId)||rememberedIngredient(d,item,tools));
}
const family=s=>(/^assaison/.test(norm(s))||norm(s)==='condiments')?'Condiments':String(s||'Sans catégorie').trim();
const id=prefix=>prefix+'-'+(root.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2));
function ensure(d){d.familyShopping??={version:1,teams:[{id:'wed-lidl',name:'Mercredi — Lidl',day:3,store:'Lidl',participants:['GG','Audrey'],active:true},{id:'thu-inter',name:'Jeudi — Intermarché',day:4,store:'Intermarché',participants:['Jérémy'],active:true},{id:'fri-inter',name:'Vendredi — Intermarché',day:5,store:'Intermarché',participants:['Audrey','Emily'],notes:'Gros conditionnements et produits non réfrigérés, selon les besoins.',active:true}],locations:[{id:'kitchen',name:'Cuisine',emoji:'🍽️'},{id:'utility',name:'Buanderie',emoji:'🧺'},{id:'bathroom',name:'Salle de bain',emoji:'🛁'},{id:'dressing',name:'Dressing',emoji:'👕'}],overrides:{},imports:{}};const s=d.familyShopping;s.overrides??={};s.imports??={};return s;}
function renameFamilies(d){for(const p of d.shoppingCatalog||[])p.family=family(p.family);for(const c of d.inventory?.categories||[])c.name=family(c.name);for(const key of ['reserveCategories','reserveCategoryOrder'])if(Array.isArray(d[key]))d[key]=[...new Set(d[key].map(family))];for(const key of ['reserveFamilies','productFamilies'])if(d[key])for(const k of Object.keys(d[key]))d[key][k]=family(d[key][k]);if(d.shoppingRouting?.families)d.shoppingRouting.families=[...new Set(d.shoppingRouting.families.map(family))];for(const r of Object.values(d.shoppingRouting?.products||{}))if(r.family)r.family=family(r.family);for(const key of ['shopRules','shoppingCategories','shoppingCategoryOrder'])if(d[key]&&typeof d[key]==='object')for(const [k,v]of Object.entries(d[key])){const next=family(k);if(next!==k){if(d[key][next]===undefined)d[key][next]=v;delete d[key][k];}if(Array.isArray(v))d[key][next]=v.map(family);}}
function similarity(a,b){const row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let diagonal=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const old=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,diagonal+(a[i-1]===b[j-1]?0:1));diagonal=old;}}return 1-row[b.length]/Math.max(1,a.length,b.length);}
function resolveFamily(d,value){const name=family(value),known=[...(d.shoppingCatalog||[]).map(p=>family(p.family)),...(d.inventory?.categories||[]).map(c=>family(c.name)),...(d.shoppingRouting?.families||[])];return known.find(v=>norm(v)===norm(name))||(name===name.toLocaleUpperCase('fr-FR')?name[0]+name.slice(1).toLocaleLowerCase('fr-FR'):name);}
function productKeys(p){const keys=[p.name,...String(p.aliases||'').split(',')];if(p.purchaseFormat&&!norm(p.name).endsWith(norm(p.purchaseFormat)))keys.unshift(p.name+' '+p.purchaseFormat);return [...new Set(keys.map(productKey).filter(Boolean))];}
function importCatalog(d,source){const state=ensure(d);if(state.imports[source.version])return {added:0,matched:0,alreadyImported:true};d.shoppingCatalog??=[];const byKey=new Map();for(const p of d.shoppingCatalog)for(const k of productKeys(p))if(!byKey.has(k))byKey.set(k,p);let added=0,matched=0,pending=0;state.importReview??=[];for(const row of source.products){const key=productKey(row.name);let p=byKey.get(key);if(p){matched++;p.importSources??=[];if(!p.importSources.includes(source.version))p.importSources.push(source.version);}else{const candidates=d.shoppingCatalog.map(p=>({id:p.id,score:similarity(productKey(p.name),key)})).filter(v=>v.score>=.78).sort((a,b)=>b.score-a.score).slice(0,3);if(candidates.length){state.importReview.push({id:id('review'),...row,candidates:candidates.map(v=>v.id)});pending++;continue;}p={id:id('catalog'),name:row.name.trim(),family:resolveFamily(d,row.family),store:'',aliases:'',notes:'',historicalStore:row.historicalStore||'',storeConfirmed:false,importSources:[source.version]};d.shoppingCatalog.push(p);for(const k of productKeys(p))byKey.set(k,p);added++;}}renameFamilies(d);state.imports[source.version]={added,matched,pending,at:new Date().toISOString()};return {added,matched,pending};}
// Exact preparation wording only; no fuzzy similarity or ingredient conversion.
function preparedName(value){const name=norm(value),front=name.match(/^(emince|hache|rape|tranche)(?:e|es|s)?\s+(?:de\s+|d')?(.+)$/),back=name.match(/^(.+?)\s+(emince|hache|rape|tranche)(?:e|es|s)?$/);return front?front[1]+'|'+productKey(front[2]):back?back[2]+'|'+productKey(back[1]):null;}
function cataloguePreparedName(p){let name=norm(p.name),format=norm(p.purchaseFormat);if(/^\d+(?:[.,]\d+)?\s*(?:g|kg|ml|cl|l)$/.test(format)){const pattern=format.replace(/\s/g,'').split('').map(c=>c.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s*');name=name.replace(new RegExp('[\\s\\-–—(]*'+pattern+'\\s*\\)?$'),'').trim();}return preparedName(name);}
function reference(item){return item.replacementTarget||(item.habitualProduct?'catalog:'+item.habitualProduct.id:item.catalogId?'catalog:'+item.catalogId:item.baseKey||item.key);}
/* Indexes live only inside an explicitly bounded, synchronous read phase. */
let productReadScope=null;
function withProductReadCache(fn){if(productReadScope)return fn();productReadScope=new WeakMap();try{return fn();}finally{productReadScope=null;}}
function invalidateProductReadCache(){if(productReadScope)productReadScope=new WeakMap();}
function productReadIndex(d){if(!productReadScope)return null;let index=productReadScope.get(d);if(index)return index;index={ids:new Map(),exact:new Map(),linked:new Map(),prepared:new Map(),ingredients:new Map(),references:new Map()};
 const add=(map,key,p)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(p);};
 for(const p of d.shoppingCatalog||[]){if(!index.ids.has(p.id))index.ids.set(p.id,p);if(!currentProduct(p))continue;for(const key of productKeys(p))add(index.exact,key,p);const prepared=cataloguePreparedName(p);if(prepared)add(index.prepared,prepared,p);for(const name of p.ingredientLinks||[])add(index.linked,name,p);}
 productReadScope.set(d,index);return index;
}
function indexMatches(map,keys){const found=new Set();for(const key of keys)for(const p of map.get(key)||[])found.add(p);return [...found];}
/* One read-only resolver for catalogue, Stock, recipe ingredients and purchases.
   Explicit IDs win; contradictory IDs and ambiguous exact matches never guess. */
function productFor(d,item,tools=root.BazarStockTools){
 if(!item)return null;const catalogue=d.shoppingCatalog||[],index=productReadIndex(d),findId=id=>index?index.ids.get(id):catalogue.find(p=>p.id===id);
 if(item.replacementTarget?.startsWith('stock:')){const stock=(d.inventory?.items||[]).find(i=>i.id===item.replacementTarget.slice(6));return stock?productFor(d,stock,tools):null;}
 const byReference=id=>{
  const card=findId(id);
  if(!item.uses?.length||item.manual||item.orphan||item.automaticRestock||currentProduct(card))return card||null;
  return officialReference(d,id);
 };
 const ids=[item.catalogId,item.habitualProduct?.id,item.replacementTarget?.startsWith('catalog:')?item.replacementTarget.slice(8):null,...(item.sourceKeys||[item.key]).filter(k=>k?.startsWith('family-catalog:')).map(k=>k.slice(15))].filter(Boolean);
 const selected=item.catalogId&&findId(item.catalogId);
 if(currentProduct(selected))return selected;
 const unique=[...new Set(ids)];
 const references=new Map(unique.map(byReference).filter(Boolean).map(card=>[card.id,card]));
 if(references.size)return references.size===1?[...references.values()][0]:null;
 if(item.manual||item.orphan||!item.uses?.length){if(unique.length)return null;}
 else {
  const remembered=rememberedIngredient(d,item,tools);
  if(remembered)return remembered;
  const matches=matchingIngredientProducts(d,item,tools);
  if(matches.length)return matches.length===1?matches[0]:null;
  // Catalogue variants rejected by its recognition rules must not re-enter through an older index.
  if(root.BazarCommercialCourses)return null;
 }
 // A physical Stock product is not a recipe ingredient to substitute.
 if(item.name&&(!item.text&&!item.uses||item.manual)){const exact=index?indexMatches(index.exact,[productKey(item.name)]):catalogue.filter(p=>currentProduct(p)&&productKeys(p).includes(productKey(item.name)));if(exact.length)return exact.length===1?exact[0]:null;}
 const texts=[...(item.texts||[]),...(item.uses||[]).map(u=>u.originalText||u.text),item.text,item.name].filter(Boolean),names=[...new Set(texts.map(t=>tools?.parseIngredient?tools.parseIngredient(t).normalized:norm(t)))];
 const linked=index?indexMatches(index.linked,names):catalogue.filter(p=>currentProduct(p)&&(p.ingredientLinks||[]).some(n=>names.includes(n)));if(linked.length)return linked.length===1?linked[0]:null;
 const exact=[item.name,item.text,...names].filter(Boolean).map(productKey),matches=index?indexMatches(index.exact,exact):catalogue.filter(p=>currentProduct(p)&&productKeys(p).some(k=>exact.includes(k)));
 if(matches.length)return matches.length===1?matches[0]:null;
 const preparation=[...new Set([item.name,item.text,...names].filter(Boolean).map(preparedName).filter(Boolean))];
 const candidates=preparation.length?(index?indexMatches(index.prepared,preparation):catalogue.filter(p=>currentProduct(p)&&preparation.includes(cataloguePreparedName(p)))):[];
 if(candidates.length)return candidates.length===1?candidates[0]:null;
 if(item.uses?.length&&!item.manual){
  const matches=matchingIngredientProducts(d,item,tools);
  if(matches.length===1)return matches[0];
 }
 return null;
}
function officialStock(d,row){
 const index=productReadIndex(d),find=id=>id&&(index?index.ids.get(id):(d.shoppingCatalog||[]).find(p=>p.id===id));
 const linked=find(row.commercialCatalogId),owner=find(row.catalogId);
 if(currentProduct(linked)&&currentProduct(owner)&&linked.id!==owner.id)return null;
 if(currentProduct(linked))return linked;
 if(currentProduct(owner))return owner;
 const equivalent=find(owner?.commercialEquivalentId);
 if(currentProduct(equivalent))return equivalent;
 // Physical counts follow an established link. A name match is only a suggestion.
 return null;
}
function stockOwnerLinks(d){
 if(!productReadScope)return withProductReadCache(()=>stockOwnerLinks(d));
 const scope=productReadIndex(d);
 if(scope?.stockOwnership)return scope.stockOwnership;
 const owners=new Map();
 for(const row of d.inventory?.items||[]){
  if(!row.catalogId)continue;
  if(!owners.has(row.catalogId))owners.set(row.catalogId,{cards:new Map(),unresolved:false});
  const entry=owners.get(row.catalogId),card=officialStock(d,row);
  if(card)entry.cards.set(card.id,card);
  else entry.unresolved=true;
 }
 if(scope)scope.stockOwnership=owners;
 return owners;
}
function officialOwner(d,owner){
 if(currentProduct(owner))return owner;
 if(!owner)return null;
 const redirect=(d.shoppingCatalog||[]).find(p=>p.id===owner.commercialEquivalentId);
 if(currentProduct(redirect))return redirect;
 const entry=stockOwnerLinks(d).get(owner.id);
 return entry&&!entry.unresolved&&entry.cards.size===1?entry.cards.values().next().value:null;
}
function historicalReference(d,owner){
 if(!['historical','household'].includes(owner?.catalogueSection)||owner.active===false)return null;
 const scope=productReadIndex(d);
 if(scope?.historical?.has(owner.id))return scope.historical.get(owner.id);
 const match=root.BazarCommercialCourses?.historicalEquivalent(owner,d.shoppingCatalog||[])||null;
 if(scope)(scope.historical??=new Map()).set(owner.id,match);
 return match;
}
function officialReference(d,id){
 if(!id)return null;
 const scope=productReadIndex(d);
 if(scope?.references.has(id))return scope.references.get(id);
 const catalog=d.shoppingCatalog||[],owner=scope?scope.ids.get(id):catalog.find(card=>card.id===id);
 const card=!owner||owner.active===false?null:officialOwner(d,owner)||(!stockOwnerLinks(d).has(id)?historicalReference(d,owner):null);
 scope?.references.set(id,card);
 return card;
}
function officialPurchase(d,item,tools=root.BazarStockTools){
 if(!item||item.orphan||item.freshWithoutReference)return null;
 if(item.oneOff){
  const stock=item.stockRowId&&(d.inventory?.items||[]).find(row=>row.id===item.stockRowId);
  return stock?officialStock(d,stock):officialReference(d,item.catalogId);
 }
 if(item.replacementTarget?.startsWith('stock:')){
  const row=(d.inventory?.items||[]).find(r=>r.id===item.replacementTarget.slice(6));
  return row?officialStock(d,row):null;
 }
 if(item.automaticRestock){
  return officialReference(d,item.automaticRestock.catalogId);
 }
 if(item.replacementTarget?.startsWith('catalog:')){
  return officialReference(d,item.replacementTarget.slice(8));
 }
 const product=productFor(d,item,tools);
 if(item.manual&&!product)return null;
 return officialReference(d,product?.id);
}
function routeFor(d,item,tools=root.BazarStockTools,legacyKey=root.shoppingProduct){
 if(item.freshRoute&&!item.routingStore)return item.freshRoute;
 const owner=item.automaticRestock&&(d.shoppingCatalog||[]).find(p=>p.id===item.automaticRestock.catalogId);
 const original=owner||productFor(d,item,tools),source=officialPurchase(d,item,tools);
 const product=source||(item.manual||item.automaticRestock||!item.text&&!item.uses?original:null),keys=[item.key,item.baseKey,...(item.sourceKeys||[]),...(item.baseKeys||[])].filter(Boolean);
 const texts=[...(item.uses||[]).map(u=>u.originalText||u.text),...(item.texts||[]),item.text,item.name,...(product?[product.name,...String(product.aliases||'').split(',')]:[])].filter(Boolean),routes=d.shoppingRouting?.products||{};
 const learned=()=>texts.flatMap(t=>{const n=tools?.parseIngredient?tools.parseIngredient(t).normalized:norm(t);return [routes['ingredient:'+n],legacyKey?routes[legacyKey(t)]:undefined];}).filter(Boolean);
 const habit=product?d.shoppingProductRoutes?.['catalog:'+product.id]:null,targetRoute=d.shoppingProductRoutes?.[item.replacementTarget],catalogKey=product?'family-catalog:'+product.id:null;
 const valid=v=>v&&v!=='À affecter'&&v!=='Sans catégorie';
 const unanimous=list=>{const values=[...new Set(list.filter(valid))];return values.length===1?values[0]:undefined;};
 const pick=values=>values.find(valid);
 // Confirmed habits affect the displayed destination, never the aggregation identity or one-off choices.
 const confirmedHabit=item.identity&&habit?.confirmed&&!item.oneOff?habit:null;
 const automaticRecipe=item.uses?.length&&!item.manual&&!hasIngredientChoice(d,item,tools);
 if(!automaticRecipe){
  const store=pick([item.oneOff?d.shops?.[item.key]:undefined,source?.store,item.routingStore,confirmedHabit?.store,d.shops?.[item.key],item.replacementStore,item.purchaseStore,item.orphan?item.store:undefined,unanimous(keys.map(k=>d.shops?.[k])),targetRoute?.store,habit?.store,product?.store,d.shops?.[catalogKey]]);
  const family=pick([item.oneOff?d.productFamilies?.[item.key]:undefined,source?.family,confirmedHabit?.family,d.productFamilies?.[item.key],item.replacementFamily,item.purchaseFamily,item.orphan?item.family:undefined,unanimous(keys.map(k=>d.productFamilies?.[k])),targetRoute?.family,habit?.family,product?.family,d.productFamilies?.[catalogKey]]);
  return {store:store||unanimous(learned().map(r=>r.store)),family:family||unanimous(learned().map(r=>r.family))};
 }
 const equivalents=matchingIngredientProducts(d,item,tools);
 const confirmed=equivalents.filter(p=>p.storeConfirmed||d.shoppingProductRoutes?.['catalog:'+p.id]?.confirmed);
 const habitFor=p=>d.shoppingProductRoutes?.['catalog:'+p.id];
 const knownStores=confirmed.map(p=>habitFor(p)?.store||p.store);
 const knownFamilies=confirmed.map(p=>habitFor(p)?.family||p.family);
 const learnedRoutes=learned();
 const isOil=/^huile(?: |$)/.test(recipeIngredient(item,tools));
 const suggestedFamily=p=>isOil&&norm(p?.family)==='conserves'&&!p?.storeConfirmed?undefined:p?.family;
 const resolvedFamily=pick([source?.family,confirmedHabit?.family,item.verifiedPurchaseRoute?item.purchaseFamily:undefined,d.productFamilies?.[item.key],item.replacementFamily,
  unanimous(keys.map(k=>d.productFamilies?.[k])),targetRoute?.family,habit?.family,
  unanimous(learnedRoutes.map(r=>r.family)),unanimous(knownFamilies),item.purchaseFamily,
  suggestedFamily(product),d.productFamilies?.[catalogKey],unanimous(equivalents.map(suggestedFamily))]);
 const resolvedStore=pick([source?.store,item.routingStore,confirmedHabit?.store,item.verifiedPurchaseRoute?item.purchaseStore:undefined,d.shops?.[item.key],item.replacementStore,
  unanimous(keys.map(k=>d.shops?.[k])),targetRoute?.store,habit?.store,
  unanimous(learnedRoutes.map(r=>r.store)),unanimous(knownStores),item.routingStore,item.purchaseStore,
  product?.store,d.shops?.[catalogKey],d.shopRules?.[resolvedFamily],
  unanimous(equivalents.map(p=>p.store))]);
 return {store:resolvedStore,family:resolvedFamily};
}
function teamFor(d,item,week){const s=ensure(d),ref=reference(item),p=productFor(d,item),override=s.overrides[week]?.[ref]??(p?s.overrides[week]?.['catalog:'+p.id]:undefined);const teamId=override?.teamId??p?.teamId??s.habits?.[ref]?.teamId??'';return s.teams.find(t=>t.id===teamId&&t.active!==false)||null;}
function transfer(d,item,week,teamId){const s=ensure(d),team=s.teams.find(t=>t.id===teamId&&t.active!==false);if(teamId&&!team)throw Error('Équipe introuvable.');s.overrides[week]??={};s.overrides[week][reference(item)]={teamId:team?.id||'',store:team?.store||''};}
function saveTeam(d,values,teamId){const s=ensure(d),existing=s.teams.find(t=>t.id===teamId),name=String(values.name||'').trim(),store=String(values.store||'').trim(),day=Number(values.day);if(!name||!store||!Number.isInteger(day)||day<0||day>6)throw Error('Renseigne le nom, le jour et le magasin.');const row=existing||{id:id('team')};Object.assign(row,{name,store,day,participants:[...new Set(values.participants||[])],notes:String(values.notes||''),active:values.active!==false});if(!existing)s.teams.push(row);return row;}
const api={officialStock,officialOwner,officialReference,officialPurchase,matchingIngredientProducts,norm,productKey,family,resolveFamily,id,ensure,renameFamilies,productKeys,importCatalog,reference,productFor,ingredientName,recipeIngredient,hasIngredientChoice,rememberIngredient,rememberedIngredient,routeFor,withProductReadCache,invalidateProductReadCache,teamFor,transfer,saveTeam};root.BazarFamilyShopping=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
