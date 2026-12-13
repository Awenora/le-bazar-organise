/* Read-only planning calculation. Recipe quantities already describe recipe.portions. */
(function(root){'use strict';
function measured(text,tools,readings=root.BazarRecipeMeasures?.ingredientAlternatives(text)||[]){
 const legacy=tools.parseIngredient(text);
 if(!readings.length)return legacy;
 const first=readings[0],same=readings.every(p=>p.dimension===first.dimension&&p.quantity===first.quantity&&p.range?.min===first.range?.min&&p.range?.max===first.range?.max);
 const name=readings.length===1?[first.head,...first.qualifiers].join(' '):readings.map(p=>p.head).join(' ou ');
 const unit=({mass:'g',volume:'ml',count:'pièce'})[first.dimension]||first.unit||'';
 return {...legacy,name:name||legacy.name,normalized:tools.normalizeName(name||legacy.name),unit,quantity:same&&first.dimension?(first.quantity??first.range?.min??null):null};
}
function catalogueCount(data,text,readings,rule,tools){
 if(readings.length!==1)return null;
 const reading=readings[0];
 if(reading.dimension||!Number.isFinite(reading.originalQuantity))return null;
 const resolver=root.BazarFamilyShopping,commercial=root.BazarCommercialCourses;
 if(!resolver||!commercial)return null;
 const explicit=!rule?.legacy&&rule?.target?.type==='catalog'?resolver.officialReference(data,rule.target.id):null;
 const candidates=explicit?[explicit]:resolver.matchingIngredientProducts(data,{text},tools);
 if(candidates.length!==1)return null;
 const p=commercial.describe(candidates[0]),unit=commercial.purchaseUnit(p);
 return commercial.unitCapacity(p,'count',unit)?reading.originalQuantity:null;
}
function collect(data,start,end,tools,asOf){
 if(!asOf){const now=new Date();asOf=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');}
 const rows=new Map(),recipes=new Map((data.recipes||[]).map(r=>[r.id,r]));
 for(const [date,slots] of Object.entries(data.plans||{})){
  if(date<start||date<asOf||date>end)continue;
  for(const [slot,meal] of Object.entries(slots)){
   if(!['midi','soir'].includes(slot))continue;
   const r=recipes.get(meal?.recipeId);if(!r||r.freeMeal)continue;
   for(const line of r.ingredients||[])for(const text of root.BazarRecipeMeasures?.ingredientParts(line)||[line]){
    if(!/\p{L}/u.test(String(text||''))||/^pour\s+(?:la\s|le\s|les\s|l['’])/i.test(String(text).trim()))continue;
    const key=tools.key(text);
    const replacements=root.BazarIngredientReplacements,local=meal.ingredientReplacements?.[key];
    const mealRule=replacements?.validRule(data,local)?local:undefined;
    const replacementRule=mealRule??replacements?.find(data,r.id,text,tools)?.rule;
    if(replacementRule?.kind==='home')continue;
    const alternatives=root.BazarRecipeMeasures?.ingredientAlternatives(text)||[];
    if(alternatives.length&&alternatives.every(p=>p.optional||root.BazarRecipeMeasures.excludeFromMenuCourses(p)))continue;
    const p=measured(text,tools,alternatives);
    const counted=catalogueCount(data,text,alternatives,replacementRule,tools);
    if(counted!==null&&p.quantity===null)Object.assign(p,{unit:'pièce',quantity:counted});
    const reference=Number(r.portions),selected=Number(meal.portions),portions=Number.isFinite(selected)&&selected>0?selected:reference,quantity=p.quantity===null?null:Number.isFinite(reference)&&reference>0&&Number.isFinite(portions)&&portions>0?p.quantity*portions/reference:p.quantity;
    const from=replacementRule?.from;
    const inferredCount=p.quantity===null&&!p.unit&&alternatives.length===1&&tools.unitInfo(from?.unit||'')[0]==='count'
     ?alternatives[0].originalQuantity:null;
    const scale=Number.isFinite(reference)&&reference>0&&Number.isFinite(portions)&&portions>0?portions/reference:1;
    const replacement=root.BazarIngredientReplacements?.apply(data,r.id,text,quantity,p.unit,tools,mealRule,
     Number.isFinite(inferredCount)?inferredCount*scale:null);
    const mapped=replacement&&!replacement.issue;
    const actualText=mapped?[replacement.quantity,replacement.unit,replacement.name].filter(value=>value!==null&&value!=='').join(' '):text;
    const actualKey=mapped?key+'::produit:'+replacement.targetKey:replacement?.issue?key+'::a-verifier:'+r.id:key;
    if(!rows.has(actualKey))rows.set(actualKey,{key:actualKey,baseKey:key,text:actualText,uses:[],...(!mapped&&counted!==null?{recipeMeasure:p}:{}),...(mapped?{replacementTarget:replacement.targetKey,replacementIdentityUnit:replacement.identityUnit,replacementName:replacement.name,replacementStockIds:replacement.stockIds,replacementPurchasePack:replacement.purchasePack,replacementPurchaseUnit:replacement.purchaseUnit,replacementPurchaseFormat:replacement.purchaseFormat,replacementBrand:replacement.brand,replacementStore:replacement.store,replacementFamily:replacement.family}:{}),...(replacement?.issue?{replacementIssue:replacement.issue}:{})});
    rows.get(actualKey).uses.push({date,slot,name:r.name,recipeId:r.id,portions,referencePortions:r.portions,text:actualText,originalText:text,purchaseCount:mapped?replacement.purchaseCount:null,quantity:mapped?replacement.quantity:quantity,unit:mapped?replacement.unit:p.unit,ingredientName:mapped?replacement.name:p.name});
   }
  }
 }
 for(const row of data.manualShopping||[]){
  if(row.shoppingWeek&&row.shoppingWeek!==start)continue;
  if(data.confirmedIngredients?.[row.key]&&data.stock?.[row.key]!==false)continue;
  // A deliberately added purchase remains separate from the calculated recipe need.
  if(!rows.has(row.key))rows.set(row.key,{...row,uses:[],manual:true});
 }
 return [...rows.values()];
}
function aggregate(rows,{tools,storeOf,familyOf}){
 const groups=new Map();
 for(const item of rows){
  const p=item.manual?tools.parseIngredient(item.text):item.recipeMeasure||measured(item.text,tools),dimension=tools.unitInfo(p.unit)[0];
  const product=item.replacementTarget?'replacement:'+item.replacementTarget+'|'+(item.replacementIdentityUnit!=null?tools.unitInfo(item.replacementIdentityUnit)[0]:dimension):item.replacementIssue?'uncertain:'+item.key:p.quantity===null?'text:'+tools.key(item.text):p.normalized+'|'+dimension;
  const store=storeOf(item),family=familyOf(item);
  const identity=JSON.stringify([item.manual?'manual:'+item.key:product,store,family]);
  if(!groups.has(identity))groups.set(identity,{...item,identity,product,store,family,name:p.name,unit:p.unit,required:0,known:p.quantity!==null,uses:[],sourceKeys:[],baseKeys:[],texts:[]});
  const g=groups.get(identity);g.sourceKeys.push(item.key);g.baseKeys.push(item.baseKey||item.key);g.texts.push(item.text);
  if(item.replacementStockIds)g.replacementStockIds=[...new Set([...(g.replacementStockIds||[]),...item.replacementStockIds])];
  const uses=item.uses||[];
  const contributions=uses.length?uses.map(u=>({...tools.parseIngredient(u.text||item.text),quantity:u.quantity,unit:u.unit||p.unit})):[p];
  for(const c of contributions){const q=tools.quantityIn({quantity:c.quantity,unit:c.unit},g.unit);if(q===null)g.known=false;else {g.required+=q;g.measured=true;}}
  for(const u of uses){if(!g.uses.some(v=>v.date===u.date&&v.slot===u.slot&&v.recipeId===u.recipeId&&v.name===u.name&&v.originalText===u.originalText))g.uses.push(u);}
 }
 return [...groups.values()].map(g=>({...g,required:g.known||g.measured?Math.round(g.required*1e8)/1e8:null,sourceKeys:[...new Set(g.sourceKeys)],baseKeys:[...new Set(g.baseKeys)]}));
}
function quantity(g,value=g.required){let unit=g.unit;if(value!==1&&['pièce','gousse','tranche','brique','boîte','sachet','pot','bouteille','paquet'].includes(unit))unit+='s';return value===null?'Quantité non précisée':new Intl.NumberFormat('fr-FR',{maximumFractionDigits:8}).format(value)+(unit?' '+unit:'');}
const api={collect,aggregate,quantity};root.BazarShoppingNeeds=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
