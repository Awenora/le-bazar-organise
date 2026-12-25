/* Recipe purchases depend on stock presence across all locations. */
(function(root){'use strict';
function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/s$/,'');}
function verified(p){return root.BazarCatalogueFamille.selectable(p);}
function catalogueCountUnit(unit,product){
 if(!verified(product))return unit;
 unit=root.BazarCatalogueFamille.packageUnitLabel(unit);
 const target=root.BazarCatalogueFamille.stockUnit(product);
 const key=root.BazarCommercialCourses.unitKey,from=key(unit),to=key(target);
 const packages=new Set(['paquet','sac','sachet','boite','conserve','box','barquette','plaquette','pack','lot','carton','pot','bouteille','flacon','tube','filet']);
 if(packages.has(to)&&(['paquet','emballage'].includes(from)||['sac','sachet'].includes(from)&&['sac','sachet'].includes(to)||['boite','conserve'].includes(from)&&['boite','conserve'].includes(to)))return target;
 return unit;
}
function unitOf(row,product){
 const catalogue=root.BazarCatalogueFamille;
 const linked=product?.id&&(row.catalogId===product.id||row.commercialCatalogId===product.id||
  row.catalogId&&catalogue.key(row.name)===catalogue.key(product.name));
 if(linked&&verified(product)){
  const fields=catalogue.commercialFields(product),managed=catalogue.stockUnit(product);
  if(managed&&row.unit&&row.format&&catalogue.key(row.unit)===catalogue.key(fields.purchaseFormat)&&
   root.BazarCommercialCourses.unitKey(row.format)===root.BazarCommercialCourses.unitKey(managed))return managed;
 }
 if(String(row.unit||'').trim())return linked&&catalogue.sameStockPackage(row,product)?catalogueCountUnit(row.unit,product):row.unit;
 const format=String(row.format||'').trim();
 if(/^(paquets?|litres?|bouteilles?|kgs?|kg|g|ml|cl|l|pieces?|pièces?|unites?|unités?|boites?|boîtes?|sachets?|pots?|tubes?|flacons?|conserves?)$/i.test(format))
  return linked&&catalogue.sameStockPackage(row,product)?catalogueCountUnit(format,product):format;
 const commercial=root.BazarCommercialCourses;
  // A canonical stock row without a supplied unit is counted in the catalogue's selling unit.
 // A name still referring to another product or shop is not enough to reinterpret a historical count.
 const sameName=product&&catalogue.key(row.name)===catalogue.key(product.name);
 if(commercial&&linked&&verified(product)&&catalogue.sameStockPackage(row,product)&&
  (row.quantity===0||sameName||!format&&row.commercialCatalogId===product.id))return catalogue.stockUnit(product);
 return '';
}
function countDetails(row,product){
 const catalogue=root.BazarCatalogueFamille;
 const quantity=Number.isFinite(row.quantity)&&row.quantity>=0?row.quantity:null;
 const unit=unitOf(row,product),officialUnit=catalogue.stockUnit(product);
 const incompatible=quantity>0&&Boolean(row.stockCountReview||catalogue.conflictingStockMeasurement(row));
 const samePackage=!officialUnit||catalogue.sameStockPackage(row,product);
 const usesCatalogue=!!officialUnit&&samePackage&&root.BazarCommercialCourses.unitKey(unit)===root.BazarCommercialCourses.unitKey(officialUnit);
 return {quantity,unit,officialUnit,incompatible,usesCatalogue,confirmed:quantity!==null&&(quantity===0||Boolean(unit)&&!incompatible)};
}
function isRestock(item){return !!(item.automaticRestock||item.restockPresentation);}
const produce=value=>root.BazarCommercialCourses?.freshIngredient(ingredient(value));
function ingredient(value){return norm(value).replace(/\s+[–—-]\s+(?:lidl|intermarche|carrefour)$/,'').replace(/[’‘]/g,"'").replace(/œ/g,'oe').replace(/[()]/g,' ').replace(/\b(?:frais|fraiches?|bio|emincee?s?|pelee?s?|coupee?s?)\b/g,'').replace(/\s+/g,' ').trim();}
function rice(value){return /^riz(?: (rond|long|basmati|thai|complet|pour risotto))?(?: (?:st eloi|saint eloi|intermarche|lidl))?$/.exec(ingredient(value));}
function minced(value){
 const text=ingredient(value);
 return /^(?:(?:boeuf|viande) hachee?|steaks? haches?(?: pur boeuf)?(?: \d+ ?%?(?: mg)?)?)$/.test(text);
}
function names(product){return [product?.name,...String(product?.aliases||'').split(/[,;\n]/)].filter(Boolean);}
function compatible(wanted,label,product){
 const target=produce(wanted);
 if(target){
  const variants=[label,...names(product)].map(produce).filter(p=>p?.family===target.family);
  const actual=variants.find(p=>p.variant);
  return !!variants.length&&(!target.variant||actual?.variant===target.variant);
 }
 const grain=rice(wanted);
 if(grain&&[label,...names(product)].map(rice).some(actual=>actual&&(!grain[1]||grain[1]===actual[1])))return true;
 if(minced(wanted)&&[label,product?.name].some(minced))return true;
 return [label,...names(product)].some(text=>ingredient(text)===ingredient(wanted)||root.BazarCommercialCourses?.sameIngredientLabel(wanted,text));
}
function aisle(name){const text=ingredient(name);if(/^(?:gruyere|emmental|parmesan|fromage|cheddar|comte|mozzarella)(?: |$)/.test(text))return 'Fromages';if(/^(?:pulpe de tomate|sauce tomate|coulis|farine|huile|tortilla|galette de ble)(?: |$)/.test(text))return 'Épicerie salée';return '';}
function unitLabel(quantity,unit){if(/^boite$/i.test(unit))unit='boîte';if(quantity>1&&/^(paquet|sachet|pot|bouteille|pack|pièce|boîte|barquette)$/i.test(unit))unit+='s';return new Intl.NumberFormat('fr-FR',{maximumFractionDigits:4}).format(quantity)+(unit?(/^\d/.test(unit)?' × ':' ')+unit:'');}
function reviewNote(measurements,stock,format,uncertain,unit){
 const instruction=!measurements.length?'La quantité dans la recette reste à préciser.':
  uncertain?'Quantité disponible à confirmer.':unit?'Le Catalogue ne donne pas l’équivalence avec le besoin de la recette. Renseigne-la si elle est connue, ou saisis la quantité à acheter.':
  'Choisis l’unité d’achat de ce produit.';
 return [...measurements.map(t=>'Besoin : '+t),...stock,
  ...(format?['Conditionnement du catalogue : '+format]:[]),instruction].join(' · ');
}
function whole(unit,tools){return !['mass','volume'].includes(tools.unitInfo(unit)[0])&&!!unit;}
function buyQuantity(quantity,unit,tools){return quantity===null?null:whole(unit,tools)?Math.ceil(quantity-1e-8):Math.round(quantity*1e8)/1e8;}
function apply(data,items,week,tools,{onStockCovered}={}){
 const family=root.BazarFamilyShopping,organisation=root.BazarCoursesOrganisation;
 const catalogue=data.shoppingCatalog||[],commercial=root.BazarCommercialCourses;
 const records=(data.inventory?.items||[]).map(row=>({row,commercial:family.officialStock(data,row),left:tools.amount(row.quantity)}));
 items=root.BazarCourseCheckout?.recipeLines(data,week,items)||items;
 const visible=item=>!isRestock(item)&&!item.manual&&!item.orphan&&item.uses?.length&&
  (item.recipePaid||!item.recipePurchaseExcluded&&!root.BazarCourseCheckout?.settled(data,week,item)&&
   (!data.shoppingExcluded?.[week]?.[item.identity]||data.shoppingExcluded[week][item.identity].reason==='covered'));
 const wanted=item=>item.uses.find(use=>use.ingredientName)?.ingredientName||item.recipeName||item.name;
 const priority=item=>item.replacementTarget?0:produce(wanted(item))?.variant?1:2;
 const ordered=items.map((item,index)=>({item,index})).filter(({item})=>visible(item)).sort((a,b)=>priority(a.item)-priority(b.item)||
  Number(!!b.item.recipePaid)-Number(!!a.item.recipePaid));
 const results=new Map();
 for(const {item,index} of ordered){
  if(item.uses.some(use=>use.homeIssue)){
   results.set(index,{...item,purchase:null,purchaseDisplay:{quantity:null,unit:'',format:''},reviewOnly:true});
   continue;
  }
  const name=wanted(item),product=family.officialPurchase(data,item,tools);
  const alternatives=root.BazarRecipeMeasures.ingredientAlternatives(name);
  const aisles=alternatives.map(({head,qualifiers})=>commercial?.freshAisle([head,...qualifiers].join(' ')));
  const freshAisle=aisles.length&&aisles.every(aisle=>aisle===aisles[0])?aisles[0]:'';
  const candidates=commercial?family.matchingIngredientProducts(data,item,tools):catalogue.filter(p=>compatible(name,p.name,p));
  const explicit=!!item.replacementTarget||!!item.habitualProduct||family?.hasIngredientChoice(data,item,tools);
  const measures=root.BazarRecipeMeasures,culinary=measures.isCulinaryUnit(item.unit);
  const spoons=item.unit==='ml'&&measures.levelSpoons(item.uses);
  const unitKey=commercial.unitKey(item.unit);
  const references=measures.culinaryReferencesFor(name,spoons);
  const grams=references.some(([,from,to])=>commercial.unitKey(from)===unitKey&&to==='g');
  const looseUnit=grams&&(culinary||spoons)?'g':culinary&&freshAisle==='Fruits et légumes'?'pièce':'';
  const option=p=>{const desc=commercial?.describe(p),unit=(desc?commercial.purchaseUnit(desc):p?.purchaseUnit)||looseUnit;
   const quantity=unit&&organisation.convert(item.required,item.unit,unit,p,null,tools,name);
   return {p,unit,quantity:Number.isFinite(quantity)&&quantity>0?quantity:null,format:desc?.pack||p?.purchaseFormat||''};};
  const freshRoute=freshAisle?{store:explicit&&product?.store||'Lidl',family:explicit&&product?.family||freshAisle}:null;
  const commercialChoices=candidates.filter(p=>verified(p)&&(!freshRoute||explicit||p.store===freshRoute.store));
  const preferredCandidates=commercialChoices.length||freshRoute?commercialChoices:candidates;
  const choices=preferredCandidates.map(option).filter(entry=>entry.quantity!==null);
  const chosen=explicit||alternatives.length<=1;
  const matched=option(chosen&&(!freshRoute||explicit||product?.store===freshRoute.store)?product:null);
  const inStock=choices.filter(({p})=>records.some(r=>r.commercial?.id===p.id&&r.left>0&&!r.row.stockCountReview));
  const preferred=explicit?matched:inStock.length===1?inStock[0]:matched.quantity!==null?matched:choices.length===1?choices[0]:matched;
  const signature=entry=>JSON.stringify([entry.quantity,entry.unit,entry.format,entry.p?.store]);
  const common=!explicit&&preferred.quantity===null&&choices.length>1&&choices.every(entry=>signature(entry)===signature(choices[0]))?choices[0]:null;
  const resolved=preferred.p||(!explicit&&chosen&&preferredCandidates.length===1?preferredCandidates[0]:null);
  const direct=new Set(item.replacementStockIds||[]);
  if(item.replacementTarget?.startsWith('stock:'))direct.add(item.replacementTarget.slice(6));
  const candidateIds=new Set(candidates.map(p=>p.id));
  const matches=records.filter(({row,commercial:c})=>direct.has(row.id)&&(!resolved||!c||c.id===resolved.id)||Boolean(resolved&&c?.id===resolved.id)||(!explicit&&(candidateIds.has(c?.id)||!c&&compatible(name,row.name,null))));
  const manual=!item.recipePaid&&(item.adjustment||item.buyManual||!item.recipeRecalculated&&item.uses.some(use=>Number.isFinite(use.purchaseCount)));
  if(manual){
   const card=resolved||product;
   const choice=verified(card)?{catalogId:card.id,purchaseDisplay:{...item.purchaseDisplay,
    quantity:item.buyManual?.quantity??item.adjustment?.quantity??item.purchaseDisplay?.quantity??item.purchase,
    unit:item.buyManual?.unit||(item.adjustment?.unitExplicit?item.adjustment.unit:'')||item.purchaseDisplay?.unit||option(card).unit,
    format:option(card).format,brand:card.brand}}:{};
   const edited=item.recipeRecalculated&&item.adjustment?{purchase:item.adjustment.quantity,
    purchaseDisplay:{...item.purchaseDisplay,quantity:item.adjustment.quantity,unit:item.adjustment.unit}}:{};
   results.set(index,{...item,...edited,...choice,...(freshRoute?{freshRoute,freshWithoutReference:!explicit&&!card}:{})});
   continue;
  }
  let remaining=item.required,used=0,uncertain=false;
  const stockNotes=[],estimateNotes=new Set();
  const estimate=(mode,notes)=>({ingredient:name,spoons,estimate:mode,notes});
  if(Number.isFinite(remaining)&&item.unit){
   for(const record of matches){
    const {row,left}=record;
    if(left===0)continue;
    if(left===null){uncertain=true;stockNotes.push('Renseigne la quantité en stock pour '+row.name+'.');continue;}
    const stockProduct=record.commercial,count=countDetails(row,stockProduct),stockUnit=count.unit;
    const capacity=count.confirmed?organisation.convert(1,stockUnit,item.unit,stockProduct,row,tools,estimate('stock',estimateNotes)):null;
    if(!Number.isFinite(capacity)||capacity<=0){
     uncertain=true;
     const recorded=unitLabel(left,stockUnit)+' en stock pour '+row.name;
     const instructions=typeof row.stockCountReview==='string'&&row.stockCountReview|| (count.incompatible?'Confirme le conditionnement réellement compté dans le Stock.':
      !stockUnit?'Renseigne l’unité de comptage dans le Stock.':
      'Il manque l’équivalence entre « '+stockUnit+' » et « '+item.unit+' ». Confirme la mesure du conditionnement ou vérifie le comptage.');
     stockNotes.push(recorded+' : '+instructions);
     continue;
    }
    const usedHere=Math.min(remaining,left*capacity);
    record.left=Math.max(0,left-usedHere/capacity);
    remaining=Math.max(0,remaining-usedHere);used+=usedHere;
    if(remaining<=1e-8)break;
   }
   if(remaining<=1e-8){
    onStockCovered?.(item);
    results.set(index,data.shoppingCaddie?.[week]?.[item.identity]?item:null);
    continue;
   }
  }
  // An explicit household confirmation remains usable when there is no inventory record.
  if(!matches.length&&!explicit&&!verified(resolved)&&(item.baseKeys||[]).some(key=>data.confirmedIngredients?.[key]&&data.stock?.[key]!==false)){results.set(index,null);continue;}
  const needed=Number.isFinite(remaining)?remaining:null;
  // Old receipts have no menu snapshot. Reopen when the Stock shows a real deficit.
  if(item.recipePaid||item.legacyRecipeReceipt&&(needed===null||uncertain)&&!data.shoppingCaddie?.[week]?.[item.identity]){
   results.set(index,null);continue;
  }
  const purchase=(chosen&&common||option(resolved)),buyIn=purchase.unit||'';
  const converted=needed===null||!buyIn||uncertain?null:organisation.convert(needed,item.unit,buyIn,purchase.p,null,tools,estimate('purchase',estimateNotes));
  const loose=produce(name)||/^(?:mass|volume)$/.test(tools.unitInfo(buyIn||item.unit)[0])||!purchase.p&&/^(?:bouquet|botte)s?$/i.test(item.unit||'');
  const recipeUnitAllowed=!culinary&&(loose||!buyIn||tools.unitInfo(item.unit)[0]==='count');
  const rawUnit=recipeUnitAllowed?item.unit:'';
  const unit=buyIn||rawUnit||'';
  const raw=uncertain?null:converted??(recipeUnitAllowed&&unit===item.unit?needed:null);
  const quantifiedNeed=needed!==null&&needed>0&&!!item.unit;
  const purchaseEstimate=quantifiedNeed&&!culinary&&!uncertain&&raw===null&&verified(purchase.p)&&!!buyIn&&whole(buyIn,tools);
  const purchaseNeedsInput=quantifiedNeed&&(uncertain||raw===null&&!purchaseEstimate);
  // A recipe can use "boîte" or "barquette" for the same kind of retail container.
  // Keep the stated count as a suggestion, without using this wording to convert the Stock.
  const wrapperLabels=new Set(['boite','barquette']);
  const requestedPackages=purchaseEstimate&&wrapperLabels.has(commercial.unitKey(item.unit))&&
   wrapperLabels.has(commercial.unitKey(buyIn))?needed:null;
  const quantity=purchaseEstimate?buyQuantity(requestedPackages??1,buyIn,tools):buyQuantity(raw,unit,tools);
  const measured=Number.isFinite(item.required)?unitLabel(item.required,item.unit):'';
  const checked=!!data.shoppingCaddie?.[week]?.[item.identity];
  const hasCountedStock=matches.some(({row,left,commercial})=>left>0&&countDetails(row,commercial).confirmed);
  const stockContextOnly=needed===null&&hasCountedStock;
  const reviewOnly=quantity===null&&!checked&&!purchaseNeedsInput;
  const currentStock=stockNotes.length?stockNotes:needed===null?matches.filter(record=>record.left>0).map(record=>unitLabel(record.left,unitOf(record.row,record.commercial))+' en stock pour '+record.row.name):[];
  const courseNote=purchaseEstimate
   ?[measured?'Besoin : '+measured:'',purchase.format?'Conditionnement du catalogue : '+purchase.format:'',
    requestedPackages!==null?'La quantité proposée reprend le nombre d’emballages indiqué dans la recette.':
     'Un conditionnement proposé. La quantité est modifiable car la conversion du besoin est inconnue.'].filter(Boolean).join(' · ')
   :quantity===null?reviewNote(measured?[measured]:[],currentStock,purchase.format,uncertain,unit):'';
  const route=common?.p||resolved;
  const freshWithoutReference=!!freshRoute&&!explicit&&!resolved;
  results.set(index,{...item,...(resolved?{catalogId:resolved.id}:{}),purchase:quantity,unroundedPurchase:requestedPackages??raw,stockAvailable:used,stockRemainder:needed,stockUncertain:uncertain,courseNote,reviewOnly,purchaseNeedsInput,purchaseEstimate,
   culinaryEstimateNotes:[...estimateNotes],
   ...(quantity===null?{reviewAction:uncertain?'stock':needed===null?'recipe':'purchase'}:{}),
   purchaseDisplay:{...item.purchaseDisplay,quantity,unit:unit||(!culinary&&purchaseNeedsInput?item.unit:''),format:purchase.format,...(purchase.p?.brand?{brand:purchase.p.brand}:{})},
   ...(!item.routingStore&&route?.store?{purchaseStore:route.store}:{}),...(freshRoute?{freshRoute,freshWithoutReference}:{}),stockContextOnly,
   ...(route?.family?{purchaseFamily:route.family}:!produce(name)&&aisle(name)&&['','Autres','Sans catégorie'].includes(item.family||'')?{purchaseFamily:aisle(name)}:{}),
   ...(verified(route)&&!explicit&&!item.routingStore?{verifiedPurchaseRoute:true}:{}),automaticMeasurement:true,
   ...(reviewOnly?{reviewMeasures:[{quantity:item.required,unit:item.unit}],reviewStock:currentStock}: {})});
 }
 const output=items.flatMap((item,index)=>results.has(index)?(results.get(index)?[results.get(index)]:[]):[item]);
 const groups=new Map(),skip=new Set();
 const byIdentity=new Map(output.map(row=>[row.identity,row]));
 // An edit of a combined quantity applies to its contributing recipe lines for this week.
 for(const row of output){
  const edited=row.adjustment?.item;
  if(!edited?.coordinatedIds?.length||!row.catalogId||edited.catalogId!==row.catalogId)continue;
  const companions=edited.coordinatedIds.map(id=>byIdentity.get(id)).filter(other=>other&&
   other!==row&&other.catalogId===row.catalogId&&!other.adjustment&&!other.buyManual&&
   !data.shoppingCaddie?.[week]?.[other.identity]&&!data.shoppingWeeklyDestinations?.[week]?.[other.identity]);
  if(!companions.length)continue;
  row.uses=[...row.uses,...companions.flatMap(other=>other.uses)];
  row.recipeNeeds=[...(row.recipeNeeds||[]),...companions.flatMap(other=>other.recipeNeeds||[])];
  row.coordinatedIds=[...new Set([...(row.coordinatedIds||[]),...companions.flatMap(other=>[other.identity,...(other.coordinatedIds||[])])])];
  for(const other of companions)skip.add(other);
 }
 for(const {item,index} of ordered){
  const row=results.get(index);
  if(!row?.automaticMeasurement||skip.has(row)||row.replacementTarget||item.routingStore||data.shoppingWeeklyDestinations?.[week]?.[row.identity])continue;
  const fresh=produce(wanted(item));
  const possible=fresh&&!fresh.variant?[...new Set(ordered.map(({item})=>produce(wanted(item))).filter(p=>p?.family===fresh.family&&p.variant).map(p=>p.variant))]:[];
  const name=fresh?fresh.family+'|'+(fresh.variant||(possible.length===1?possible[0]:'')):ingredient(wanted(item));
  const key=JSON.stringify([row.catalogId||name,row.freshRoute?.store||(row.verifiedPurchaseRoute?row.purchaseStore:row.purchaseStore||row.store),
   row.freshRoute?.family||(row.verifiedPurchaseRoute?row.purchaseFamily:row.purchaseFamily||row.family),row.reviewOnly||false,row.reviewOnly?'':row.purchaseDisplay.unit]);
  const old=groups.get(key);
  if(!old){groups.set(key,row);continue;}
  // Preserve the lead line's identity, including when it has already been checked.
  if(data.shoppingCaddie?.[week]?.[row.identity])continue;
  if(data.shoppingCaddie?.[week]?.[old.identity]&&!data.shoppingStockReceipts?.[week]?.[old.identity]?.coordinatedIds?.includes(row.identity))continue;
  if(row.reviewOnly){
   old.reviewMeasures.push(...row.reviewMeasures);
   old.reviewStock=[...new Set([...old.reviewStock,...row.reviewStock])];
   const quantities=new Map();let incomplete=false;
   for(const measure of old.reviewMeasures){
    if(!Number.isFinite(measure.quantity)||!measure.unit){incomplete=true;continue;}
    const [dimension,factor]=tools.unitInfo(measure.unit),entry=quantities.get(dimension)||{quantity:0,unit:measure.unit,factor};
    entry.quantity+=measure.quantity*factor/entry.factor;quantities.set(dimension,entry);
   }
   const measurements=[...quantities.values()].map(q=>unitLabel(q.quantity,q.unit));
   if(incomplete&&measurements.length)old.reviewStock=[...new Set([...old.reviewStock,'Une recette sans quantité précisée'])];
   old.stockUncertain||=row.stockUncertain;
   old.stockContextOnly=old.stockContextOnly&&row.stockContextOnly;
   old.courseNote=reviewNote(measurements,old.reviewStock,old.purchaseDisplay.format,old.stockUncertain,old.purchaseDisplay.unit);
  }
  else{
   if((!Number.isFinite(row.unroundedPurchase)||!Number.isFinite(old.unroundedPurchase))&&
      !row.purchaseEstimate&&!old.purchaseEstimate&&!row.purchaseNeedsInput&&!old.purchaseNeedsInput)continue;
   const known=[old.unroundedPurchase,row.unroundedPurchase].filter(Number.isFinite);
   old.unroundedPurchase=known.length?known.reduce((sum,value)=>sum+value,0):null;
   old.purchaseEstimate||=row.purchaseEstimate;
   old.purchaseNeedsInput||=row.purchaseNeedsInput;
   old.stockUncertain||=row.stockUncertain;
   old.courseNote=[...new Set([old.courseNote,row.courseNote].filter(Boolean))].join(' · ');
   old.purchase=old.purchaseDisplay.quantity=old.purchaseNeedsInput?null:
    old.unroundedPurchase===null&&old.purchaseEstimate?1:buyQuantity(old.unroundedPurchase,old.purchaseDisplay.unit,tools);
  }
  old.culinaryEstimateNotes=[...new Set([...(old.culinaryEstimateNotes||[]),...(row.culinaryEstimateNotes||[])])];
  old.uses=[...old.uses,...row.uses];
  old.recipeNeeds=[...(old.recipeNeeds||[]),...(row.recipeNeeds||[])];
  old.coordinatedIds=[...new Set([...(old.coordinatedIds||[]),row.identity,...(row.coordinatedIds||[])])];
  skip.add(row);
 }
 // A missing second quantity is a detail on the same purchase, not another purchase.
 const measuredRows=output.filter(row=>!skip.has(row)&&row.automaticMeasurement&&!row.reviewOnly&&Number.isFinite(row.purchase)&&row.purchase>0);
 const routeOf=row=>[row.freshRoute?.store||row.purchaseStore||row.store,row.freshRoute?.family||row.purchaseFamily||row.family].join('|');
 for(const row of output){
  if(skip.has(row)||!row.reviewOnly||row.required!==null||!row.uses?.length||row.replacementTarget||row.replacementIssue||
   data.shoppingExcluded?.[week]?.[row.identity]||data.shoppingWeeklyDestinations?.[week]?.[row.identity])continue;
  const key=commercial?.matchKey(wanted(row));
  if(!key&&!row.catalogId)continue;
  const matches=measuredRows.filter(other=>!other.replacementTarget&&routeOf(other)===routeOf(row)&&
   !data.shoppingCaddie?.[week]?.[other.identity]&&!data.shoppingExcluded?.[week]?.[other.identity]&&
   (row.catalogId&&other.catalogId?row.catalogId===other.catalogId:key&&key===commercial?.matchKey(wanted(other))));
  if(matches.length!==1)continue;
  const lead=matches[0];
  lead.uses=[...lead.uses,...row.uses];
  lead.recipeNeeds=[...(lead.recipeNeeds||[]),...(row.recipeNeeds||[])];
  lead.courseNote=[...new Set([lead.courseNote,row.courseNote].filter(Boolean))].join(' · ');
  lead.coordinatedIds=[...new Set([...(lead.coordinatedIds||[]),row.identity,...(row.coordinatedIds||[])])];
  skip.add(row);
 }
 return output.filter(row=>!skip.has(row));
}
function recipeAvailability(data,recipe,tools){
 const needs=root.BazarShoppingNeeds,measures=root.BazarRecipeMeasures;
 const day='2000-01-03';
 // Preview one recipe at its original portions, independently of orders and past meals.
 const preview={...data,plans:{[day]:{midi:{recipeId:recipe.id}}},manualShopping:[],
  shoppingStockReceipts:{},shoppingCaddie:{},shoppingExcluded:{},shoppingQuantities:{},shoppingBuyQuantities:{},
  confirmedIngredients:{},stock:{}};
 const covered=new Set();
 root.BazarFamilyShopping.withProductReadCache(()=>{
  const rows=needs.collect(preview,day,day,tools,day);
  const items=needs.aggregate(rows,{tools,storeOf:()=>'',familyOf:()=>''});
  apply(preview,items,day,tools,{onStockCovered:item=>{
   for(const use of item.uses)if(use.recipeId===recipe.id)covered.add(use.originalText);
  }});
 });
 return (recipe.ingredients||[]).map(line=>{
  const parts=measures.ingredientParts(line);
  return parts.length>0&&parts.every(text=>covered.has(text));
 });
}
const api={norm,verified,catalogueCountUnit,unitOf,countDetails,isRestock,apply,recipeAvailability};root.BazarPurchaseStock=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
