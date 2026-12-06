/* Recipe purchases depend on stock presence across all locations. */
(function(root){'use strict';
function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/s$/,'');}
function unitOf(row){if(String(row.unit||'').trim())return row.unit;const format=String(row.format||'').trim();return /^(paquets?|litres?|bouteilles?|kgs?|kg|g|ml|cl|l|pieces?|pièces?|unites?|unités?|boites?|boîtes?|sachets?|pots?|tubes?|flacons?|conserves?)$/i.test(format)?format:'';}
function isRestock(item){return !!(item.automaticRestock||item.restockPresentation);}
function produce(value){
 const m=/^(oignon|tomate|poivron|carotte)(?:s)?(?: (jaune|rouge|blanc|vert|orange|violet|cerise|grappe|primeur)(?:e?s?)?)?$/.exec(ingredient(value));
 return m&&{kind:m[1],variant:m[2]||''};
}
function ingredient(value){return norm(value).replace(/œ/g,'oe').replace(/[()]/g,' ').replace(/\b(?:frais|fraiches?|bio|emincee?s?|pelee?s?|coupee?s?)\b/g,'').replace(/\s+/g,' ').trim();}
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
 if(minced(wanted)&&[label,product?.name].some(minced))return true;
 return [label,...names(product)].some(text=>ingredient(text)===ingredient(wanted));
}
function aisle(name){const text=ingredient(name);if(/^(?:gruyere|emmental|parmesan|fromage|cheddar|comte|mozzarella)(?: |$)/.test(text))return 'Fromages';if(/^(?:pulpe de tomate|sauce tomate|coulis|farine|huile|tortilla|galette de ble)(?: |$)/.test(text))return 'Épicerie salée';return '';}
function whole(unit,tools){return !['mass','volume'].includes(tools.unitInfo(unit)[0])&&!!unit;}
function buyQuantity(quantity,unit,tools){return quantity===null?null:whole(unit,tools)?Math.ceil(quantity-1e-8):Math.round(quantity*1e8)/1e8;}
function apply(data,items,week,tools){
 const family=root.BazarFamilyShopping,organisation=root.BazarCoursesOrganisation;
 const records=(data.inventory?.items||[]).map(row=>({row,product:family?.productFor(data,row,tools),left:tools.amount(row.quantity)}));
 const catalogue=data.shoppingCatalog||[];
 const visible=item=>!isRestock(item)&&!item.manual&&!item.orphan&&item.uses?.length&&
  !data.shoppingStockReceipts?.[week]?.[item.identity]?.finalized&&(!data.shoppingExcluded?.[week]?.[item.identity]||data.shoppingExcluded[week][item.identity].reason==='covered');
 const wanted=item=>item.uses.find(use=>use.ingredientName)?.ingredientName||item.recipeName||item.name;
 const priority=item=>item.replacementTarget?0:produce(wanted(item))?.variant?1:2;
 const ordered=items.map((item,index)=>({item,index})).filter(({item})=>visible(item)).sort((a,b)=>priority(a.item)-priority(b.item));
 const results=new Map();
 for(const {item,index} of ordered){
  const name=wanted(item),product=family?.productFor(data,item,tools);
  const candidates=product?[]:catalogue.filter(p=>compatible(name,p.name,p));
  const resolved=product||(candidates.length===1?candidates[0]:null);
  const direct=new Set(item.replacementStockIds||[]);
  if(item.replacementTarget?.startsWith('stock:'))direct.add(item.replacementTarget.slice(6));
  const explicit=!!item.replacementTarget||!!item.habitualProduct||family?.hasIngredientChoice(data,item,tools);
  const matches=records.filter(({row,product:p})=>direct.has(row.id)||(resolved&&p?.id===resolved.id)||(!explicit&&compatible(name,row.name,p)));
  const manual=item.adjustment||item.buyManual||(item.uses||[]).some(use=>Number.isFinite(use.purchaseCount));
  if(manual){results.set(index,item);continue;}
  let remaining=item.required,used=0,uncertain=false;
  if(Number.isFinite(remaining)&&item.unit){
   for(const record of matches){
    const {row,left}=record;
    if(left===0)continue;
    if(left===null){uncertain=true;continue;}
    const capacity=organisation.convert(1,unitOf(row),item.unit,record.product,row,tools);
    if(!Number.isFinite(capacity)||capacity<=0){uncertain=true;continue;}
    const usedHere=Math.min(remaining,left*capacity);
    record.left=Math.max(0,left-usedHere/capacity);
    remaining=Math.max(0,remaining-usedHere);used+=usedHere;
    if(remaining<=1e-8)break;
   }
   if(remaining<=1e-8){results.set(index,data.shoppingCaddie?.[week]?.[item.identity]?item:null);continue;}
  }
  // An explicit household confirmation remains usable when there is no inventory record.
  if(!matches.length&&!explicit&&(item.baseKeys||[]).some(key=>data.confirmedIngredients?.[key]&&data.stock?.[key]!==false)){results.set(index,null);continue;}
  const purchaseUnit=resolved?.purchaseUnit||item.unit||'conditionnement';
  const needed=Number.isFinite(remaining)?remaining:null;
  const converted=needed===null?null:organisation.convert(needed,item.unit,purchaseUnit,resolved,null,tools);
  const unit=converted!==null?purchaseUnit:needed!==null&&item.unit?item.unit:purchaseUnit;
  const quantity=buyQuantity(converted??needed,unit,tools);
  results.set(index,{...item,...(resolved?{catalogId:resolved.id}:{}),purchase:quantity,unroundedPurchase:converted??needed,stockAvailable:used,stockRemainder:needed,stockUncertain:uncertain,
   purchaseDisplay:{...item.purchaseDisplay,quantity,unit,format:resolved?.purchaseFormat||item.purchaseDisplay?.format||''},
   ...(resolved?.store&&!item.routingStore?{purchaseStore:resolved.store}:{}),...(!resolved&&produce(name)&&!item.routingStore?{purchaseStore:'Lidl',purchaseFamily:'Fruits et légumes'}:{}),
   ...(resolved?.family?{purchaseFamily:resolved.family}:!produce(name)&&aisle(name)&&['','Autres','Sans catégorie'].includes(item.family||'')?{purchaseFamily:aisle(name)}:{})});
 }
 const output=items.flatMap((item,index)=>results.has(index)?(results.get(index)?[results.get(index)]:[]):[item]);
 const groups=new Map(),skip=new Set();
 for(const {item,index} of ordered){
  const row=results.get(index);
  if(!row||!Number.isFinite(row.unroundedPurchase)||row.replacementTarget)continue;
  const fresh=produce(wanted(item));
  const possible=fresh&&!fresh.variant?[...new Set(ordered.map(({item})=>produce(wanted(item))).filter(p=>p?.kind===fresh.kind&&p.variant).map(p=>p.variant))]:[];
  const name=fresh?fresh.kind+'|'+(fresh.variant||(possible.length===1?possible[0]:'')):null;
  if(!row.catalogId&&!name)continue;
  const key=JSON.stringify([row.catalogId||name,row.purchaseStore||row.store,row.purchaseFamily||row.family,row.purchaseDisplay.unit]);
  const old=groups.get(key);
  if(!old){groups.set(key,row);continue;}
  // Preserve the lead line's identity, including when it has already been checked.
  if(data.shoppingCaddie?.[week]?.[row.identity])continue;
  old.unroundedPurchase+=row.unroundedPurchase;
  old.purchase=old.purchaseDisplay.quantity=buyQuantity(old.unroundedPurchase,old.purchaseDisplay.unit,tools);
  old.uses=[...old.uses,...row.uses];
  old.coordinatedIds=[...new Set([...(old.coordinatedIds||[]),row.identity,...(row.coordinatedIds||[])])];
  skip.add(row);
 }
 return output.filter(row=>!skip.has(row));
}
const api={norm,unitOf,isRestock,apply};root.BazarPurchaseStock=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
