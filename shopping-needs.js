/* Read-only planning calculation. Recipe quantities already describe recipe.portions. */
(function(root){'use strict';
const planningMeals=root.BazarPlanningMeals||(typeof module!=='undefined'&&module.exports?require('./planning-meals.js'):null);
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
 function collectRecipe(r,date,slot,scale,portions,mealRules,parents){
  for(const line of r.ingredients||[])for(const text of root.BazarRecipeMeasures?.ingredientParts(line)||[line]){
   if(!/\p{L}/u.test(String(text||''))||/^pour\s+(?:la\s|le\s|les\s|l['’])/i.test(String(text).trim()))continue;
   const key=tools.key(text),memoryTools=root.BazarStockTools||tools;
   const replacements=root.BazarIngredientReplacements,local=mealRules?.[memoryTools.key(text)]??mealRules?.[key];
   const mealRule=replacements?.validRule(data,local)?local:undefined;
   const replacementRule=mealRule??replacements?.find(data,r.id,text,memoryTools)?.rule;
   const alternatives=root.BazarRecipeMeasures?.ingredientAlternatives(text)||[];
   if(alternatives.length&&alternatives.every(p=>p.optional||root.BazarRecipeMeasures.excludeFromMenuCourses(p)))continue;
   const p=measured(text,tools,alternatives);
   const savedMeasure=replacementRule?.measurement;
   const correction=savedMeasure&&root.BazarRecipeMeasures?.confirmedMeasurement(savedMeasure.quantity,savedMeasure.unit);
   if(correction)Object.assign(p,correction);
   const counted=p.quantity===null?catalogueCount(data,text,alternatives,replacementRule,tools):null;
   if(counted!==null)Object.assign(p,{unit:'pièce',quantity:counted});
   const quantity=p.quantity===null?null:p.quantity*scale;
   const from=replacementRule?.from;
   const inferredCount=p.quantity===null&&!p.unit&&alternatives.length===1&&tools.unitInfo(from?.unit||'')[0]==='count'
    ?alternatives[0].originalQuantity:null;
   let homeIssue='';
   if(replacementRule?.kind==='home'){
    const home=replacementRule.homeRecipe;
    if(!home)continue;
    const linked=recipes.get(home.recipeId);
    const yieldMeasure=root.BazarRecipeMeasures.confirmedMeasurement(home.quantity,home.unit);
    const need=yieldMeasure&&root.BazarCoursesOrganisation.convert(quantity,p.unit,yieldMeasure.unit,null,null,tools,p.name);
    if(linked&&!linked.freeMeal&&linked.ingredients?.length&&!parents.includes(linked.id)&&need>0){
     const batches=need/yieldMeasure.quantity;
     collectRecipe(linked,date,slot,batches,Number(linked.portions)*batches,null,[...parents,linked.id]);
     continue;
    }
    homeIssue='Vérifie la recette maison associée, son rendement ou la quantité nécessaire.';
   }
   const replacement=root.BazarIngredientReplacements?.apply(data,r.id,text,quantity,p.unit,memoryTools,mealRule,
    Number.isFinite(inferredCount)?inferredCount*scale:null);
   const issue=homeIssue||replacement?.issue;
   const mapped=replacement&&!issue;
   const actualText=mapped?[replacement.quantity,replacement.unit,replacement.name].filter(value=>value!==null&&value!=='').join(' '):text;
   const identity=mapped?key+'::produit:'+replacement.targetKey:issue?key+'::a-verifier:'+r.id:key;
   const actualKey=correction?identity+'::mesure:'+p.unit:identity;
   if(!rows.has(actualKey))rows.set(actualKey,{key:identity,baseKey:key,text:actualText,uses:[],...(!mapped&&(counted!==null||correction)?{recipeMeasure:p}:{}),...(mapped?{replacementTarget:replacement.targetKey,replacementIdentityUnit:replacement.identityUnit,replacementName:replacement.name,replacementStockIds:replacement.stockIds,replacementPurchasePack:replacement.purchasePack,replacementPurchaseUnit:replacement.purchaseUnit,replacementPurchaseFormat:replacement.purchaseFormat,replacementBrand:replacement.brand,replacementStore:replacement.store,replacementFamily:replacement.family}:{}),...(issue?{replacementIssue:issue}:{})});
   rows.get(actualKey).uses.push({date,slot,name:r.name,recipeId:r.id,portions,referencePortions:r.portions,quantityMissing:p.quantity===null,recipeQuantity:p.quantity,recipeUnit:p.unit,confirmedUnit:correction?savedMeasure.unit:undefined,homeIssue,text:actualText,originalText:text,purchaseCount:mapped?replacement.purchaseCount:null,quantity:mapped?replacement.quantity:quantity,unit:mapped?replacement.unit:p.unit,ingredientName:mapped?replacement.name:p.name});
  }
 }
 for(const [date,slots] of Object.entries(data.plans||{})){
  if(date<start||date<asOf||date>end)continue;
  for(const [slot,meal] of planningMeals.entries(slots)){
   const r=recipes.get(meal?.recipeId);if(!r||r.freeMeal)continue;
   const reference=Number(r.portions),selected=Number(meal.portions);
   const portions=Number.isFinite(selected)&&selected>0?selected:reference;
   const scale=reference>0&&portions>0?portions/reference:1;
   collectRecipe(r,date,slot,scale,portions,meal.ingredientReplacements,[r.id]);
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
