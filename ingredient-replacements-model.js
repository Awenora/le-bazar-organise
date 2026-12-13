/* Explicit purchased product choices. Never changes recipes, inventory or guessed names. */
(function(root){'use strict';
function sourceKey(text,tools){return tools.key(text);}
function habitualKey(text,tools){return tools.parseIngredient(text).normalized;}
function signature(text,tools){
 const key=root.BazarCommercialCourses?.matchKey(text)||habitualKey(text,tools);
 return key?'ingredient:'+key:'';
}
function habitualRule(data,text,tools){
 const key=signature(text,tools),legacy=habitualKey(text,tools),rules=data.ingredientReplacements?.habitual||{};
 if(key&&Object.hasOwn(rules,key))return rules[key];
 if(Object.hasOwn(rules,legacy))return rules[legacy];
 // Read old choices until they are explicitly confirmed or removed.
 const previous=data.shoppingIngredientProducts||{};
 const oldKey=[key,legacy].find(name=>name&&Object.hasOwn(previous,name));
 if(!oldKey)return undefined;
 const id=previous[oldKey];
 return id?{kind:'catalog-choice',target:{type:'catalog',id},legacy:true}:{disabled:true};
}
function find(data,recipeId,text,tools){
 const local=data.ingredientReplacements?.recipes?.[recipeId]?.[sourceKey(text,tools)];
 if(validRule(data,local)&&local.kind!=='measurement')return {rule:local,scope:'recipe'};
 const habitual=habitualRule(data,text,tools),inherited=validRule(data,habitual)?habitual:undefined;
 if(local?.kind==='measurement')return {rule:inherited?{...inherited,measurement:local.measurement}:local,scope:'recipe'};
 return {rule:inherited,scope:'habitual'};
}
function product(data,target){if(target?.type==='stock')return (data.inventory?.items||[]).find(p=>p.id===target.id);if(target?.type==='catalog')return (data.shoppingCatalog||[]).find(p=>p.id===target.id);return null;}
function catalogueTarget(data,owner){
 return root.BazarFamilyShopping?.officialReference(data,owner?.id)||null;
}
function validRule(data,rule){
 if(!rule)return false;
 // A deliberately disabled recipe rule keeps overriding the habitual choice.
 if(rule.disabled||rule.kind==='home'||rule.kind==='measurement')return true;
 const original=product(data,rule.target);
 if(!original||original.active===false)return false;
 const household=original.catalogueSection==='household'||!original.catalogueSection&&['purchase-choice','association'].includes(rule.kind);
 return rule.target.type==='stock'||household&&!original.commercialEquivalentId||Boolean(catalogueTarget(data,original));
}
function effectiveProduct(data,target){const original=product(data,target);return target?.type==='catalog'?catalogueTarget(data,original)||original:original;}
function validate(data,rule,tools){if(!rule||rule.disabled||rule.kind==='home'||rule.kind==='measurement')return null;if(!product(data,rule.target))return 'Choisis un produit.';if(rule.purchaseCount!==undefined&&(!Number.isFinite(rule.purchaseCount)||rule.purchaseCount<0))return 'Indique une quantité positive ou zéro.';return null;}
function apply(data,recipeId,text,quantity,unit,tools,override,inferredCount=null){const found=validRule(data,override)?{rule:override,scope:'meal'}:find(data,recipeId,text,tools),rule=found.rule;if(!rule||rule.disabled||['catalog-choice','measurement','home'].includes(rule.kind))return null;const issue=validate(data,rule,tools);if(issue)return {issue};const original=product(data,rule.target),official=rule.target.type==='catalog'?catalogueTarget(data,original):null;
 const p=official||original,route=data.shoppingProductRoutes?.[rule.target.type+':'+rule.target.id];
 const {from,to}=rule;
 const comparable=rule.kind!=='purchase-choice'&&Number.isFinite(from?.quantity)&&from.quantity>0&&Number.isFinite(to?.quantity)&&to.quantity>0&&from.unit&&to.unit
  ?Number.isFinite(quantity)?root.BazarCoursesOrganisation.convert(quantity,unit,from.unit,null,null,tools):inferredCount:null;
 const converted=Number.isFinite(comparable);
 // Preserve the confirmed product. Its documented capacity wins over an older ratio for the same ingredient.
 const key=root.BazarCommercialCourses?.unitKey;
 const selling=official&&root.BazarCatalogueFamille.stockUnit(official);
 const exact=converted&&selling&&key&&key(to.unit)===key(selling)&&key(unit)!==key(selling)&&
  root.BazarFamilyShopping.matchingIngredientProducts(data,{text},tools).some(card=>card.id===official.id)
  ?root.BazarCoursesOrganisation.convert(quantity,unit,selling,official,null,tools):null;
 return {rule,scope:found.scope,quantity:converted?exact??comparable/from.quantity*to.quantity:quantity,unit:converted?to.unit:unit,identityUnit:converted?unit:null,name:p.name,targetKey:rule.target.type+':'+rule.target.id,store:route?.store||rule.store,family:route?.family||rule.family,purchasePack:p.purchasePack||rule.purchasePack,purchaseUnit:p.purchaseUnit||rule.purchaseUnit||'pièce',purchaseFormat:p.purchaseFormat||rule.purchaseFormat,brand:official?.brand??rule.purchaseBrand??p.brand,purchaseCount:rule.kind==='purchase-choice'?rule.purchaseCount:null,stockIds:rule.target.type==='stock'?[rule.target.id]:(p.stockIds||[])};}
function put(data,recipeId,text,scope,rule,tools){const error=validate(data,rule,tools);if(error)throw Error(error);if(!['recipe','habitual'].includes(scope))throw Error('Choisis la portée de cette correspondance.');data.ingredientReplacements??={version:1,recipes:{},habitual:{}};const cfg=data.ingredientReplacements;cfg.recipes??={};cfg.habitual??={};if(scope==='recipe'){if(!recipeId)throw Error('Recette introuvable.');cfg.recipes[recipeId]??={};cfg.recipes[recipeId][sourceKey(text,tools)]=structuredClone(rule);}else cfg.habitual[signature(text,tools)]=structuredClone(rule);}
// Reject loops in linked recipes, including links reached through existing choices.
function canLinkHome(data,ownerId,targetId,tools){
 const recipes=new Map((data.recipes||[]).map(recipe=>[recipe.id,recipe]));
 const visited=new Set();
 function visitsOwner(id){
  if(id===ownerId)return true;
  if(visited.has(id))return false;
  visited.add(id);
  const recipe=recipes.get(id);
  return (recipe?.ingredients||[]).some(line=>(root.BazarRecipeMeasures?.ingredientParts(line)||[line]).some(text=>{
   const {rule}=find(data,id,text,tools);
   return rule?.kind==='home'&&rule.homeRecipe&&visitsOwner(rule.homeRecipe.recipeId);
  }));
 }
 return Boolean(recipes.get(targetId)&&!recipes.get(targetId).freeMeal&&!visitsOwner(targetId));
}
function remove(data,recipeId,text,scope,tools){const cfg=data.ingredientReplacements;if(!cfg)return;if(scope==='recipe'){const key=sourceKey(text,tools),rules=cfg.recipes?.[recipeId];if(rules?.[key]?.measurement)rules[key]={kind:'measurement',measurement:rules[key].measurement};else if(rules)delete rules[key];}else if(scope==='habitual')put(data,recipeId,text,scope,{disabled:true},tools);}
/* Allocate available quantity once across all needs for the same explicitly linked product.
   A manual purchase choice is never overwritten. Incompatible quantities stay visible. */
function stockRemainders(data,rows,tools){
 const budgets=new Map();
 return rows.map(row=>{
  const ids=row.replacementStockIds;
  if(row.replacementTarget||!Array.isArray(ids)||!ids.length||row.manual||!row.known||row.replacementIssue)return row;
  const candidates=[];
  for(const id of new Set(ids)){
   const item=(data.inventory?.items||[]).find(i=>i.id===id);
   if(!item)return {...row,stockUncertain:true};
   const quantity=tools.amount(item.quantity),measure=data.inventory?.unitModel===2&&item.packSize?{quantity:quantity===null?null:quantity*item.packSize.quantity,unit:item.packSize.unit}:item;
   if(tools.quantityIn(measure,row.unit)===null)return {...row,stockUncertain:true};
   if(!budgets.has(id))budgets.set(id,{quantity:tools.amount(measure.quantity),unit:measure.unit});
   candidates.push(budgets.get(id));
  }
  let remaining=row.required,used=0;
  for(const b of candidates){const available=tools.quantityIn(b,row.unit),take=Math.min(remaining,Math.max(0,available));remaining-=take;used+=take;b.quantity-=tools.quantityIn({quantity:take,unit:row.unit},b.unit)||0;}
  const manual=!!row.adjustment||!!row.buyManual;
  return {...row,stockAvailable:used,stockRemainder:Math.max(0,remaining),purchase:manual?row.purchase:Math.max(0,remaining)};
 });
}
function purchaseRows(data,rows,week,tools){return rows.map(row=>{
 if(!row.replacementTarget||row.replacementIssue)return row;
 const cut=row.replacementTarget.indexOf(':'),target={type:row.replacementTarget.slice(0,cut),id:row.replacementTarget.slice(cut+1)},original=product(data,target);if(!original)return row;
 const official=target.type==='catalog'?catalogueTarget(data,original):null,actual=official||original;
 const pack=actual.purchasePack||row.replacementPurchasePack,purchaseUnit=actual.purchaseUnit||row.replacementPurchaseUnit||'pièce',format=pack?quantityText(pack.quantity,pack.unit):actual.purchaseFormat||row.replacementPurchaseFormat||'',p={...actual,brand:row.replacementBrand??actual.brand,purchasePack:pack,purchaseUnit,purchaseFormat:format},buyKey=row.identity+'|'+original.id,manual=data.shoppingBuyQuantities?.[week]?.[buyKey]||data.shoppingBuyQuantities?.[week]?.[row.identity+'|'+p.id];
 const counts=(row.uses||[]).map(u=>u.purchaseCount),chosen=counts.length&&counts.every(n=>Number.isFinite(n))?counts.reduce((a,b)=>a+b,0):null;
 return {...row,name:actual.name,habitualProduct:p,buyKey,buyManual:manual||null,adjustment:manual||row.adjustment,recipeRequired:row.required,recipeUnit:row.unit,conversionNeeded:false,needChanged:!!manual&&manual.needAtEdit!==row.required,purchaseDisplay:{quantity:manual?.quantity??chosen,unit:manual?.unit||purchaseUnit,format,brand:row.replacementBrand??actual.brand??''}};
 });}
function quantityText(quantity,unit){return new Intl.NumberFormat('fr-FR',{maximumFractionDigits:4}).format(quantity)+' '+unit;}
const api={sourceKey,habitualKey,signature,habitualRule,find,product,effectiveProduct,catalogueTarget,validRule,validate,apply,put,remove,canLinkHome,stockRemainders,purchaseRows};root.BazarIngredientReplacements=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
