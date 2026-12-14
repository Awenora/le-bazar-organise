/* Courses-only presentation and explicit packaging. Never rewrites stored categories. */
(function(root){'use strict';
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').replace(/œ/g,'oe').replace(/[^a-z0-9]+/g,' ').trim();
const groups={Viandes:['viande','viandes','boucherie'],'Fruits et légumes':['fruits','legumes','fruits et legumes'],'Boulangerie et viennoiseries':['boulangerie','viennoiserie','viennoiseries'],Fromages:['fromage','fromages'],'Crèmerie':['cremerie','produits laitiers'],Surgelés:['surgele','surgeles'],'Épicerie salée':['epicerie salee'],'Petit déjeuner':['petit dej','petit dejeuner'],Goûter:['gouter'],Pâtisserie:['patisserie'],Apéritif:['apperitif','aperitif'],'Épicerie du monde':['epicerie monde','epicerie du monde']};
function family(v){const key=norm(v);return Object.keys(groups).find(k=>groups[k].includes(key))||String(v||'Sans catégorie').trim();}
function families(d,store){return [...new Set([...(d.shoppingCategories?.[store]||[]),...(d.shoppingRouting?.families||[]),...(d.shoppingCatalog||[]).filter(p=>!store||p.store===store).map(p=>p.family),...Object.values(d.productFamilies||{})].filter(Boolean).map(family))].sort((a,b)=>a.localeCompare(b,'fr',{sensitivity:'base',numeric:true}));}
function addFamily(d,store,name){if(!String(name||'').trim())throw Error('Indique un nom de rayon.');name=family(name);if(!name||norm(name)==='sans categorie')throw Error('Indique un nom de rayon.');const existing=families(d).find(v=>norm(v)===norm(name));name=existing||name;d.shoppingCategories??={};d.shoppingCategories[store]??=[];if(!d.shoppingCategories[store].some(v=>norm(family(v))===norm(name)))d.shoppingCategories[store].push(name);return name;}
function purchaseUnit(p){return p?.purchaseUnit||'';}
function container(unit){return norm(unit).replace(/s$/,'');}
function formatSize(format){
 const match=String(format||'').trim().match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l)$/i);
 return match?{quantity:Number(match[1].replace(',','.')),unit:match[2]}:null;
}
function size(p,row){
 const product=root.BazarCommercialCourses?.describe(p);
 return row?.packSize||formatSize(row?.format)||product?.purchasePack||formatSize(product?.pack);
}
function count(unit){return /^(paquets?|bo[iî]tes?|bouteilles?|sachets?|pots?|barquettes?|briques?|flacons?|tubes?|packs?|lots?|cartons?|pi[eè]ces?)$/i.test(String(unit||'').trim());}
const piecesPerWhole=new Map([['demi',2],['quartier',4]]);
function convert(q,from,to,p,row,tools=root.BazarStockTools,context){
 const ingredient=typeof context==='string'?context:context?.ingredient;
 const exact=convertExact(q,from,to,p,row,tools,ingredient);
 if(exact!==null||!ingredient||!Number.isFinite(q)||!context?.estimate)return exact;
 const bridge=(fromUnit,toUnit)=>convertExact(1,fromUnit,toUnit,p,row,tools,ingredient);
 for(const [,source,target,typical,low,high,note] of root.BazarRecipeMeasures.culinaryReferencesFor(ingredient,context.spoons)){
  const intoSource=bridge(from,source),fromTarget=bridge(target,to);
  const intoTarget=bridge(from,target),fromSource=bridge(source,to);
  if(intoSource&&fromTarget){
   context.notes?.add(note);
   return q*intoSource*(context.estimate==='stock'?low:typical)*fromTarget;
  }
  if(intoTarget&&fromSource){
   context.notes?.add(note);
   return q*intoTarget/(context.estimate==='stock'?high:typical)*fromSource;
  }
 }
 return null;
}
function convertExact(q,from,to,p,row,tools,ingredient){
 if(!Number.isFinite(q)||!from||!to)return null;
 const commercial=root.BazarCommercialCourses;
 const info=unit=>root.BazarRecipeMeasures?.measureOf(unit)||tools.unitInfo(unit);
 const physical=dimension=>dimension==='mass'||dimension==='volume';
 const [fromDimension,fromFactor]=info(from),[toDimension,toFactor]=info(to);
 if(fromDimension===toDimension)return q*fromFactor/toFactor;
 const key=commercial?.unitKey||container;
 if(key(from)&&key(from)===key(to))return q;
 if(!commercial)return null;
 const product=commercial.describe(p),selling=commercial.purchaseUnit(product),sellingKey=key(selling);
 const stockUnit=row&&(row.unit||row.format);
 const intoSelling=!!sellingKey&&key(to)===sellingKey;
 const fromContainer=key(from)===sellingKey||!intoSelling&&!physical(fromDimension)&&stockUnit&&key(from)===key(stockUnit);
 const [outer,inner,dimension,factor,multiply]=fromContainer
  ?[from,to,toDimension,toFactor,true]:[to,from,fromDimension,fromFactor,false];
 const baseDimension=physical(dimension)?dimension:dimension==='count'?'count':key(inner);
 const capacity=key(outer)===sellingKey&&sellingKey?commercial.unitCapacity(product,baseDimension,outer):null;
 if(!physical(dimension)){
  if(capacity)return multiply?q*capacity/factor:q*factor/capacity;
  // Halves and quarters describe a fraction of a whole fresh ingredient.
  // Other cuts, such as slices and cloves, have no fixed yield per piece.
  if(!ingredient||!commercial.isFreshProduce(ingredient)||p&&!commercial.isFreshProduce(product.name))return null;
  const parts=unit=>piecesPerWhole.get(key(unit));
  const pieces=unit=>key(unit)==='piece'?1:key(unit)===sellingKey&&sellingKey?commercial.unitCapacity(product,'count',unit):null;
  const sourceParts=parts(from),targetParts=parts(to);
  const sourcePieces=pieces(from),targetPieces=pieces(to);
  if(sourceParts&&targetPieces)return q/(sourceParts*targetPieces);
  if(targetParts&&sourcePieces)return q*sourcePieces*targetParts;
  return sourceParts&&targetParts?q*targetParts/sourceParts:null;
 }
 function mass(option){
  const parsed=option&&info(option.unit);
  return parsed?.[0]===dimension&&Number.isFinite(option.quantity)&&option.quantity>0?option.quantity*parsed[1]:null;
 }
 const stored=row?[row.packSize,formatSize(row.format),formatSize(stockUnit)].map(mass).filter(Number.isFinite):[];
 if(new Set(stored).size>1)return null;
 const legacy=!p||!root.BazarCatalogueFamille?.selectable(p);
 const known=stored[0]||capacity||(legacy&&key(outer)===sellingKey?mass(size(p,row)):null);
 return known?multiply?q*known/factor:q*factor/known:null;
}
function classify(d,item,week,store,rayon,remember=false){if(!['Lidl','Intermarché','Autres','Carrefour'].includes(store))throw Error('Choisis un magasin.');const resolver=root.BazarFamilyShopping,official=resolver.officialPurchase(d,item),p=official||resolver.productFor(d,item);if(remember&&!p&&!item.oneOff)throw Error('Associe d’abord cet ingrédient à un produit pour mémoriser son classement.');rayon=family(rayon||'Sans catégorie');d.shoppingWeeklyDestinations??={};d.shoppingWeeklyDestinations[week]??={};d.shoppingWeeklyDestinations[week][item.identity]={store,family:rayon};if(remember&&official){root.BazarCatalogueFamille.saveCard(d,{...official,store,family:rayon,storeConfirmed:true},official);resolver.invalidateProductReadCache();}else if(remember&&p&&!item.oneOff){d.shoppingProductRoutes??={};d.shoppingProductRoutes['catalog:'+p.id]={...d.shoppingProductRoutes['catalog:'+p.id],store,family:rayon,confirmed:true};}if(remember&&item.oneOff){rememberOccasional(d,item.name,store,rayon);}return {store,family:rayon};}
function rememberOccasional(d,name,store,rayon){d.shoppingOccasionalProducts??={};const key=norm(name);if(!key)throw Error('Indique un produit.');d.shoppingOccasionalProducts[key]={name:name.trim(),store,family:family(rayon)};}
function coordinate(d,items,week,tools=root.BazarStockTools){const result=[...items],checked=i=>d.shoppingCaddie?.[week]?.[i.identity],excluded=i=>d.shoppingExcluded?.[week]?.[i.identity],finalized=i=>d.shoppingStockReceipts?.[week]?.[i.identity]?.finalized;for(const auto of result.filter(i=>i.automaticRestock&&!excluded(i)&&!finalized(i))){const p=root.BazarFamilyShopping.officialPurchase(d,auto,tools);if(!p)continue;const matches=result.filter(i=>i!==auto&&!i.automaticRestock&&!i.manual&&!finalized(i)&&(checked(auto)?excluded(i)?.reason==='covered'&&excluded(i).by===auto.identity:!checked(i)&&!excluded(i))&&i.uses?.length&&!d.shoppingWeeklyDestinations?.[week]?.[i.identity]&&root.BazarFamilyShopping.officialPurchase(d,i,tools)?.id===p.id);if(!matches.length||matches.some(i=>i.stockIssue))continue;const unit=auto.purchaseDisplay?.unit||auto.unit,base=auto.purchaseDisplay?.quantity??auto.purchase;if(!Number.isFinite(base)||auto.stockIssue)continue;const quantities=matches.map(i=>convert(i.purchaseDisplay?.quantity??i.purchase,i.purchaseDisplay?.unit||i.unit,unit,p,null,tools));if(quantities.some(q=>q===null))continue;/* Explicit manual purchase quantities stay separate, never silently increased. */
 if(matches.some(i=>i.buyManual||i.adjustment))continue;
 const total=quantities.reduce((a,b)=>a+b,0),manual=auto.adjustment?.stockPurchaseOverride||auto.buyManual;if(manual&&base<total)continue;
 const quantity=manual?base:Math.max(base,count(unit)?Math.ceil(total-1e-8):Math.round(total*1e8)/1e8),index=result.indexOf(auto);result[index]={...auto,purchase:quantity,purchaseDisplay:{...(auto.purchaseDisplay||{}),quantity,unit},uses:[...(auto.uses||[]),...matches.flatMap(i=>i.uses||[])],recipeNeeds:matches.flatMap(i=>i.recipeNeeds||[]),coordinatedIds:[...new Set([...(auto.coordinatedIds||[]),...matches.flatMap(i=>[i.identity,...(i.coordinatedIds||[])])])],coordinatedSources:matches.map(i=>({identity:i.identity,uses:i.uses,quantity:i.purchase,unit:i.unit})),culinaryEstimateNotes:[...new Set(matches.flatMap(i=>i.culinaryEstimateNotes||[]))],purchaseOrigins:['Restock','Recettes']};for(const match of matches)result.splice(result.indexOf(match),1);
 }return result;}
const api={norm,family,families,addFamily,purchaseUnit,size,convert,classify,rememberOccasional,coordinate};root.BazarCoursesOrganisation=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
