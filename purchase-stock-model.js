/* Recipe purchases depend on stock presence across all locations. */
(function(root){'use strict';
function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/s$/,'');}
function verified(p){return root.BazarCatalogueFamille.selectable(p);}
function catalogueCountUnit(unit,product){
 if(!verified(product))return unit;
 const target=root.BazarCatalogueFamille.stockUnit(product);
 const key=root.BazarCommercialCourses.unitKey,from=key(unit),to=key(target);
 const packages=new Set(['paquet','sac','sachet','boite','conserve','box','barquette','plaquette','pack','lot','carton','pot','bouteille','flacon','tube','filet']);
 if(packages.has(to)&&(['paquet','emballage'].includes(from)||['sac','sachet'].includes(from)&&['sac','sachet'].includes(to)||['boite','conserve'].includes(from)&&['boite','conserve'].includes(to)))return target;
 return unit;
}
function unitOf(row,product){
 const catalogue=root.BazarCatalogueFamille;
 const linked=product?.id&&(row.catalogId===product.id||row.commercialCatalogId===product.id);
 if(linked&&verified(product)){
  const fields=catalogue.commercialFields(product),managed=catalogue.stockUnit(product);
  if(managed&&row.unit&&row.format&&catalogue.key(row.unit)===catalogue.key(fields.purchaseFormat)&&
   root.BazarCommercialCourses.unitKey(row.format)===root.BazarCommercialCourses.unitKey(managed))return managed;
 }
 if(String(row.unit||'').trim())return linked&&catalogue.sameStockPackage(row,product)?catalogueCountUnit(row.unit,product):row.unit;
 const format=String(row.format||'').trim();
 if(format)return /^(paquets?|litres?|bouteilles?|kgs?|kg|g|ml|cl|l|pieces?|pièces?|unites?|unités?|boites?|boîtes?|sachets?|pots?|tubes?|flacons?|conserves?)$/i.test(format)?(linked&&catalogue.sameStockPackage(row,product)?catalogueCountUnit(format,product):format):'';
 const commercial=root.BazarCommercialCourses;
  // A canonical stock row without a supplied unit is counted in the catalogue's selling unit.
 // A name still referring to another product or shop is not enough to reinterpret a historical count.
 if(commercial&&linked&&verified(product)&&catalogue.sameStockPackage(row,product)&&
  (row.quantity===0||catalogue.key(row.name)===catalogue.key(product.name)))return catalogue.stockUnit(product);
 return '';
}
function isRestock(item){return !!(item.automaticRestock||item.restockPresentation);}
function produce(value){
 const m=/^(oignon|tomate|poivron|carotte)(?:s)?(?: (jaune|rouge|blanc|vert|orange|violet|cerise|grappe|primeur)(?:e?s?)?)?$/.exec(ingredient(value));
 return m&&{kind:m[1],variant:m[2]||''};
}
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
  const variants=[label,...names(product)].map(produce).filter(p=>p?.kind===target.kind);
  const actual=variants.find(p=>p.variant);
  return !!variants.length&&(!target.variant||actual?.variant===target.variant);
 }
 const grain=rice(wanted);
 if(grain&&[label,...names(product)].map(rice).some(actual=>actual&&(!grain[1]||grain[1]===actual[1])))return true;
 if(minced(wanted)&&[label,product?.name].some(minced))return true;
 return [label,...names(product)].some(text=>ingredient(text)===ingredient(wanted)||root.BazarCommercialCourses?.sameIngredientLabel(wanted,text));
}
function aisle(name){const text=ingredient(name);if(/^(?:gruyere|emmental|parmesan|fromage|cheddar|comte|mozzarella)(?: |$)/.test(text))return 'Fromages';if(/^(?:pulpe de tomate|sauce tomate|coulis|farine|huile|tortilla|galette de ble)(?: |$)/.test(text))return 'Épicerie salée';return '';}
function unitLabel(quantity,unit){if(quantity>1&&/^(paquet|sachet|pot|bouteille|pack|pièce)$/i.test(unit))unit+='s';return new Intl.NumberFormat('fr-FR',{maximumFractionDigits:4}).format(quantity)+(unit?(/^\d/.test(unit)?' × ':' ')+unit:'');}
function reviewNote(measurements,stock,format,uncertain){
 return [...measurements.map(t=>'Besoin : '+t),...(!measurements.length?['Quantité de la recette à préciser']:[]),...stock,
  ...(format?['Conditionnement du catalogue : '+format]:[]),...(uncertain?['Quantité disponible à confirmer']:measurements.length?['Quantité d’achat à préciser']:[])].join(' · ');
}
function whole(unit,tools){return !['mass','volume'].includes(tools.unitInfo(unit)[0])&&!!unit;}
function buyQuantity(quantity,unit,tools){return quantity===null?null:whole(unit,tools)?Math.ceil(quantity-1e-8):Math.round(quantity*1e8)/1e8;}
function apply(data,items,week,tools){
 const family=root.BazarFamilyShopping,organisation=root.BazarCoursesOrganisation;
 const catalogue=data.shoppingCatalog||[],commercial=root.BazarCommercialCourses;
 const records=(data.inventory?.items||[]).map(row=>({row,commercial:family.officialStock(data,row),left:tools.amount(row.quantity)}));
 const visible=item=>!isRestock(item)&&!item.manual&&!item.orphan&&item.uses?.length&&
  !data.shoppingStockReceipts?.[week]?.[item.identity]?.finalized&&!root.BazarCourseCheckout?.settled(data,week,item)&&(!data.shoppingExcluded?.[week]?.[item.identity]||data.shoppingExcluded[week][item.identity].reason==='covered');
 const wanted=item=>item.uses.find(use=>use.ingredientName)?.ingredientName||item.recipeName||item.name;
 const priority=item=>item.replacementTarget?0:produce(wanted(item))?.variant?1:2;
 const ordered=items.map((item,index)=>({item,index})).filter(({item})=>visible(item)).sort((a,b)=>priority(a.item)-priority(b.item));
 const results=new Map();
 for(const {item,index} of ordered){
  const name=wanted(item),product=family.officialPurchase(data,item,tools);
  const alternatives=root.BazarRecipeMeasures.ingredientAlternatives(name);
  const aisles=alternatives.map(({head,qualifiers})=>commercial?.freshAisle([head,...qualifiers].join(' ')));
  const freshAisle=aisles.length&&aisles.every(aisle=>aisle===aisles[0])?aisles[0]:'';
  const candidates=commercial?family.matchingIngredientProducts(data,item,tools):catalogue.filter(p=>compatible(name,p.name,p));
  const explicit=!!item.replacementTarget||!!item.habitualProduct||family?.hasIngredientChoice(data,item,tools);
  const option=p=>{const desc=commercial?.describe(p),unit=desc?commercial.purchaseUnit(desc):p?.purchaseUnit;
   const quantity=unit&&organisation.convert(item.required,item.unit,unit,p,null,tools);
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
  const matches=records.filter(({row,commercial:c})=>direct.has(row.id)||Boolean(resolved&&c?.id===resolved.id)||(!explicit&&(candidateIds.has(c?.id)||!c&&compatible(name,row.name,null))));
  const manual=item.adjustment||item.buyManual||(item.uses||[]).some(use=>Number.isFinite(use.purchaseCount));
  if(manual){results.set(index,freshRoute?{...item,freshRoute,freshWithoutReference:!explicit&&!resolved}:item);continue;}
  let remaining=item.required,used=0,uncertain=false;const stockNotes=[];
  if(Number.isFinite(remaining)&&item.unit){
   for(const record of matches){
    const {row,left}=record;
    if(left===0)continue;
    if(left===null){uncertain=true;stockNotes.push(record.row.name+' : stock non compté');continue;}
    const stockProduct=record.commercial,stockUnit=unitOf(row,stockProduct);
    const capacity=row.stockCountReview||root.BazarCatalogueFamille.conflictingStockMeasurement(row)?null:organisation.convert(1,stockUnit,item.unit,stockProduct,row,tools);
    if(!Number.isFinite(capacity)||capacity<=0){uncertain=true;stockNotes.push(unitLabel(left,stockUnit)+' en stock pour '+row.name);continue;}
    const usedHere=Math.min(remaining,left*capacity);
    record.left=Math.max(0,left-usedHere/capacity);
    remaining=Math.max(0,remaining-usedHere);used+=usedHere;
    if(remaining<=1e-8)break;
   }
   if(remaining<=1e-8){results.set(index,data.shoppingCaddie?.[week]?.[item.identity]?item:null);continue;}
  }
  // An explicit household confirmation remains usable when there is no inventory record.
  if(!matches.length&&!explicit&&(item.baseKeys||[]).some(key=>data.confirmedIngredients?.[key]&&data.stock?.[key]!==false)){results.set(index,null);continue;}
  const needed=Number.isFinite(remaining)?remaining:null;
  const purchase=(chosen&&common||option(resolved)),buyIn=purchase.unit||'';
  const converted=needed===null||!buyIn?null:organisation.convert(needed,item.unit,buyIn,purchase.p,null,tools);
  const loose=produce(name)||/^(?:mass|volume)$/.test(tools.unitInfo(buyIn||item.unit)[0])||!purchase.p&&/^(?:bouquet|botte)s?$/i.test(item.unit||'');
  const rawUnit=loose||tools.unitInfo(item.unit)[0]==='count'?item.unit:'';
  const unit=buyIn||rawUnit||'';
  const raw=uncertain?null:converted??((loose||tools.unitInfo(item.unit)[0]==='count')&&unit===item.unit?needed:null);
  const quantity=buyQuantity(raw,unit,tools);
  const measured=Number.isFinite(item.required)?unitLabel(item.required,item.unit):'';
  const checked=!!data.shoppingCaddie?.[week]?.[item.identity];
  const hasCountedStock=matches.some(({row,left,commercial})=>left>0&&!row.stockCountReview&&!!unitOf(row,commercial)&&!root.BazarCatalogueFamille.conflictingStockMeasurement(row));
  const stockContextOnly=needed===null&&hasCountedStock;
  const reviewOnly=quantity===null&&!checked;
  const currentStock=stockNotes.length?stockNotes:needed===null?matches.filter(record=>record.left>0).map(record=>unitLabel(record.left,unitOf(record.row,record.commercial))+' en stock pour '+record.row.name):[];
  const courseNote=quantity===null?reviewNote(measured?[measured]:[],currentStock,purchase.format,uncertain):'';
  const route=common?.p||resolved;
  const freshWithoutReference=!!freshRoute&&!explicit&&!resolved;
  results.set(index,{...item,...(resolved?{catalogId:resolved.id}:{}),purchase:quantity,unroundedPurchase:raw,stockAvailable:used,stockRemainder:needed,stockUncertain:uncertain,courseNote,reviewOnly,
   purchaseDisplay:{...item.purchaseDisplay,quantity,unit,format:purchase.format},
   ...(!item.routingStore&&route?.store?{purchaseStore:route.store}:{}),...(freshRoute?{freshRoute,freshWithoutReference}:{}),stockContextOnly,
   ...(route?.family?{purchaseFamily:route.family}:!produce(name)&&aisle(name)&&['','Autres','Sans catégorie'].includes(item.family||'')?{purchaseFamily:aisle(name)}:{}),
   ...(verified(route)&&!explicit&&!item.routingStore?{verifiedPurchaseRoute:true}:{}),automaticMeasurement:true,
   ...(reviewOnly?{reviewMeasures:[{quantity:item.required,unit:item.unit}],reviewStock:currentStock}: {})});
 }
 const output=items.flatMap((item,index)=>results.has(index)?(results.get(index)?[results.get(index)]:[]):[item]);
 const groups=new Map(),skip=new Set();
 for(const {item,index} of ordered){
  const row=results.get(index);
  if(!row?.automaticMeasurement||row.replacementTarget||item.routingStore||data.shoppingWeeklyDestinations?.[week]?.[row.identity])continue;
  const fresh=produce(wanted(item));
  const possible=fresh&&!fresh.variant?[...new Set(ordered.map(({item})=>produce(wanted(item))).filter(p=>p?.kind===fresh.kind&&p.variant).map(p=>p.variant))]:[];
  const name=fresh?fresh.kind+'|'+(fresh.variant||(possible.length===1?possible[0]:'')):ingredient(wanted(item));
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
   old.courseNote=reviewNote(measurements,old.reviewStock,old.purchaseDisplay.format,old.stockUncertain);
  }
  else{
   if(!Number.isFinite(row.unroundedPurchase)||!Number.isFinite(old.unroundedPurchase))continue;
   old.unroundedPurchase+=row.unroundedPurchase;
   old.purchase=old.purchaseDisplay.quantity=buyQuantity(old.unroundedPurchase,old.purchaseDisplay.unit,tools);
  }
  old.uses=[...old.uses,...row.uses];
  old.coordinatedIds=[...new Set([...(old.coordinatedIds||[]),row.identity,...(row.coordinatedIds||[])])];
  skip.add(row);
 }
 return output.filter(row=>!skip.has(row));
}
const api={norm,verified,catalogueCountUnit,unitOf,isRestock,apply};root.BazarPurchaseStock=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
