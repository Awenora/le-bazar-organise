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
 const unit=purchaseUnit(p)||p?.restock?.unit;
 const sameContainer=!row||container(row.unit||row.format)===container(unit);
 const candidates=[row?.packSize,formatSize(row?.format)];
 if(sameContainer){
  candidates.push(p?.purchasePack,formatSize(p?.purchaseFormat));
 }
 return candidates.find(v=>v&&Number.isFinite(v.quantity)&&v.quantity>0&&/^(kg|g|ml|cl|l)$/i.test(v.unit));
}
function count(unit){return /^(paquets?|bo[iî]tes?|bouteilles?|sachets?|pots?|barquettes?|briques?|flacons?|tubes?|packs?|lots?|cartons?|pi[eè]ces?)$/i.test(String(unit||'').trim());}
function convert(q,from,to,p,row,tools=root.BazarStockTools){
 if(!Number.isFinite(q)||!from||!to)return null;
 const commercial=root.BazarCommercialCourses;
 const info=unit=>root.BazarRecipeMeasures?.measureOf(unit)||tools.unitInfo(unit);
 const amountIn=info(to),wanted=amountIn[0];
 const details=commercial?.describe(p),sellingUnit=details&&commercial.purchaseUnit(details);
 const sameSellingUnit=unit=>sellingUnit&&commercial.unitKey(sellingUnit)===commercial.unitKey(unit);
 const fromInfo=info(from),fromDimension=fromInfo[0];
 const physical=dimension=>['mass','volume'].includes(dimension);
 // A price or reference format per kilo/litre is not a package conversion.
 if(physical(wanted)&&fromDimension===wanted)return q*fromInfo[1]/amountIn[1];
 // Prefer the catalogue's selling unit and capacity over inherited package metadata.
 if(p&&root.BazarCatalogueFamille?.selectable(p)){
  const measure=physical(fromDimension)&&sameSellingUnit(to)?fromInfo:physical(wanted)&&sameSellingUnit(from)?amountIn:null;
  if(measure){
   const capacity=commercial.unitCapacity(details,measure[0],sellingUnit);
   const legacy=[row?.packSize,root.BazarCatalogueFamille.packSize(row?.format)].filter(Boolean);
   const disagrees=legacy.some(size=>{
    const [dimension,factor]=tools.unitInfo(size.unit);
    return dimension===measure[0]&&Math.abs(size.quantity*factor-capacity)>1e-8;
   });
   if(capacity&&!disagrees)return physical(wanted)?q*capacity/amountIn[1]:q*fromInfo[1]/capacity;
   // An explicit stock measurement can still be counted. A commercial conversion must be documented on the card.
   if(!row)return null;
  }
 }
 const measured=option=>{
  if(!option||!['mass','volume'].includes(wanted))return null;
  const [dimension,factor]=tools.unitInfo(option.unit);
  return dimension===wanted&&Number.isFinite(option.quantity)&&option.quantity>0?option.quantity*factor:null;
 };
 // A legacy '250 g' unit and a conflicting pack size are not interchangeable.
 if(row&&['mass','volume'].includes(wanted)){
  const evidence=[row.packSize,formatSize(row.format),formatSize(from)].map(measured).filter(x=>x!==null);
  if(new Set(evidence).size>1)return null;
  if(evidence.length&&(count(from)||tools.unitInfo(from)[0].startsWith('custom:')))return q*evidence[0]/amountIn[1];
 }
 if(row&&['mass','volume'].includes(tools.unitInfo(from)[0])&&(count(to)||tools.unitInfo(to)[0].startsWith('custom:'))){
  const perUnit=convert(1,to,from,p,row,tools);
  return perUnit?q/perUnit:null;
 }
 if(commercial){
  const product=commercial.describe(p),packUnit=commercial.purchaseUnit(product);
  if(!row||!row.packSize){
   const fromInfo=tools.unitInfo(from),toInfo=tools.unitInfo(to);
   const matching=unit=>packUnit&&commercial.unitKey(packUnit)===commercial.unitKey(unit);
   if(matching(from)&&['mass','volume'].includes(toInfo[0])){
    const capacity=commercial.unitCapacity(product,toInfo[0],packUnit);
    if(capacity)return q*capacity/toInfo[1];
   }
   if(matching(to)&&['mass','volume'].includes(fromInfo[0])){
    const capacity=commercial.unitCapacity(product,fromInfo[0],packUnit);
    if(capacity)return q*fromInfo[1]/capacity;
   }
   if(matching(from)||matching(to)){
    const conversion=commercial.stockIncrement(product,{unit:to,quantity:1},from);
    if(conversion?.multiplier)return q*conversion.multiplier;
   }
  }
 }
 if(container(from)===container(to))return q;
 const direct=tools.quantityIn({quantity:q,unit:from},to);
 if(direct!==null)return direct;
 const pack=size(p,row);
 if(!pack)return null;
 const samePack=unit=>count(unit)&&container(unit)===container(row?(row.unit||row.format):(purchaseUnit(p)||p?.restock?.unit));
 if(samePack(from))return tools.quantityIn({quantity:q*pack.quantity,unit:pack.unit},to);
 if(samePack(to)){const amount=tools.quantityIn({quantity:q,unit:from},pack.unit);return amount===null?null:amount/pack.quantity;}return null;}
function classify(d,item,week,store,rayon,remember=false){if(!['Lidl','Intermarché','Autres','Carrefour'].includes(store))throw Error('Choisis un magasin.');const resolver=root.BazarFamilyShopping,official=resolver.officialPurchase(d,item),p=official||resolver.productFor(d,item);if(remember&&!p&&!item.oneOff)throw Error('Associe d’abord cet ingrédient à un produit pour mémoriser son classement.');rayon=family(rayon||'Sans catégorie');d.shoppingWeeklyDestinations??={};d.shoppingWeeklyDestinations[week]??={};d.shoppingWeeklyDestinations[week][item.identity]={store,family:rayon};if(remember&&official){root.BazarCatalogueFamille.saveCard(d,{...official,store,family:rayon,storeConfirmed:true},official);resolver.invalidateProductReadCache();}else if(remember&&p&&!item.oneOff){d.shoppingProductRoutes??={};d.shoppingProductRoutes['catalog:'+p.id]={...d.shoppingProductRoutes['catalog:'+p.id],store,family:rayon,confirmed:true};}if(remember&&item.oneOff){rememberOccasional(d,item.name,store,rayon);}return {store,family:rayon};}
function rememberOccasional(d,name,store,rayon){d.shoppingOccasionalProducts??={};const key=norm(name);if(!key)throw Error('Indique un produit.');d.shoppingOccasionalProducts[key]={name:name.trim(),store,family:family(rayon)};}
function coordinate(d,items,week,tools=root.BazarStockTools){const result=[...items],checked=i=>d.shoppingCaddie?.[week]?.[i.identity],excluded=i=>d.shoppingExcluded?.[week]?.[i.identity],finalized=i=>d.shoppingStockReceipts?.[week]?.[i.identity]?.finalized;for(const auto of result.filter(i=>i.automaticRestock&&!excluded(i)&&!finalized(i))){const p=root.BazarFamilyShopping.officialPurchase(d,auto,tools);if(!p)continue;const matches=result.filter(i=>i!==auto&&!i.automaticRestock&&!i.manual&&!finalized(i)&&(checked(auto)?excluded(i)?.reason==='covered'&&excluded(i).by===auto.identity:!checked(i)&&!excluded(i))&&i.uses?.length&&!d.shoppingWeeklyDestinations?.[week]?.[i.identity]&&root.BazarFamilyShopping.officialPurchase(d,i,tools)?.id===p.id);if(!matches.length||matches.some(i=>i.stockIssue))continue;const unit=auto.purchaseDisplay?.unit||auto.unit,base=auto.purchaseDisplay?.quantity??auto.purchase;if(!Number.isFinite(base)||auto.stockIssue)continue;const quantities=matches.map(i=>convert(i.purchaseDisplay?.quantity??i.purchase,i.purchaseDisplay?.unit||i.unit,unit,p,null,tools));if(quantities.some(q=>q===null))continue;/* Explicit manual purchase quantities stay separate, never silently increased. */
 if(matches.some(i=>i.buyManual||i.adjustment))continue;
 const total=quantities.reduce((a,b)=>a+b,0),manual=auto.adjustment?.stockPurchaseOverride||auto.buyManual;if(manual&&base<total)continue;
 const quantity=manual?base:Math.max(base,count(unit)?Math.ceil(total-1e-8):Math.round(total*1e8)/1e8),index=result.indexOf(auto);result[index]={...auto,purchase:quantity,purchaseDisplay:{...(auto.purchaseDisplay||{}),quantity,unit},uses:[...(auto.uses||[]),...matches.flatMap(i=>i.uses||[])],coordinatedIds:[...new Set([...(auto.coordinatedIds||[]),...matches.flatMap(i=>[i.identity,...(i.coordinatedIds||[])])])],coordinatedSources:matches.map(i=>({identity:i.identity,uses:i.uses,quantity:i.purchase,unit:i.unit})),purchaseOrigins:['Restock','Recettes']};for(const match of matches)result.splice(result.indexOf(match),1);
 }return result;}
const api={norm,family,families,addFamily,purchaseUnit,size,convert,classify,rememberOccasional,coordinate};root.BazarCoursesOrganisation=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
