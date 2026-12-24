/* Checking selects purchases; checkout records their arrival in the inventory. */
(function(root){'use strict';
function receipt(d,wk,item){return d.shoppingStockReceipts?.[wk]?.[item.identity];}
function manualSource(identity){
 try{const source=JSON.parse(identity)[0];return typeof source==='string'&&source.startsWith('manual:')?source:null;}catch{return null;}
}
function orderKey(item){
 const source=item.manual&&manualSource(item.identity);
 return source&&/^manual:(?:one-off-|automatic-restock:)/.test(source)?source.slice(7):null;
}
function habitualSource(d,identity){
 try{
  const [kind,id,,dimension]=JSON.parse(identity);
  if(kind!=='habitual'||!dimension)return null;
  const product=root.BazarFamilyShopping.officialReference(d,id);
  return product?{from:id,id:product.id,dimension}:null;
 }catch{return null;}
}
function settled(d,wk,item,currentWeek){
 const year=d.shoppingStockReceipts?.[wk]||{},direct=year[item.identity];
 const complete=r=>r?.finalized===true||Boolean(currentWeek&&wk<currentWeek&&r?.applied&&r.stockId);
 if(complete(direct))return true;
 const source=item.manual?manualSource(item.identity):null,habitual=habitualSource(d,item.identity);
 // Each one-off purchase and automatic Restock cycle has a permanent order key.
 // A stale device can move that order to a different week without changing its key.
 const order=orderKey(item);
 if(order&&d.shoppingOrderCheckouts?.[order])return true;
 if(order&&Object.entries(d.shoppingStockReceipts||{}).some(([week,receipts])=>
  week!==wk&&Object.entries(receipts).some(([id,r])=>manualSource(id)===source&&
   (r?.finalized===true||Boolean(r?.applied&&r.stockId)))))return true;
 return Object.entries(year).some(([id,r])=>{
  if(!complete(r))return false;
  if((source&&manualSource(id)===source)||r.coordinatedIds?.includes(item.identity))return true;
  const prior=habitual&&habitualSource(d,id);
  return Boolean(prior&&prior.from!==habitual.from&&prior.id===habitual.id&&prior.dimension===habitual.dimension);
 });
}
function listed(d,wk,items){return items.filter(i=>!d.shoppingExcluded?.[wk]?.[i.identity]&&!settled(d,wk,i));}
function pending(d,wk,items){return listed(d,wk,items).filter(i=>d.shoppingCaddie?.[wk]?.[i.identity]);}
function recipeIdentity(identity,revision){return revision?JSON.stringify(['recipe-complement',identity,revision]):identity;}
function recipeLines(d,wk,items){
 const received=d.shoppingStockReceipts?.[wk]||{},covered=new Map();
 function remember(identity,need){
  if(!covered.has(identity)||covered.get(identity).revision<=need.revision)covered.set(identity,need);
 }
 for(const [identity,r] of Object.entries(received)){
  if(r?.finalized!==true)continue;
  for(const id of [identity,...(r.coordinatedIds||[])])if(!covered.has(id))remember(id,{revision:0});
  for(const need of r.recipeNeeds||[])remember(need.identity,need);
 }
 return items.map(item=>{
  if(item.manual||item.automaticRestock||item.restockPresentation||item.orphan||!item.uses?.length)return item;
  // Compare grocery demand independently of moving the same meal within the week.
  const uses=item.uses.map(use=>JSON.stringify([use.recipeId,use.originalText||use.text,use.unit,use.quantity,use.purchaseCount])).sort();
  const signature=JSON.stringify([item.required,item.unit,uses]);
  const previous=covered.get(item.identity)||(settled(d,wk,item)?{revision:0}:null);
  const need={identity:item.identity,revision:0,signature};
  if(!previous)return {...item,recipeNeeds:[need]};
  const paid=previous.signature===signature;
  need.revision=previous.revision+(paid?0:1);
  const identity=recipeIdentity(item.identity,need.revision);
  const buyKey=item.buyKey&&identity+'|'+item.habitualProduct?.id;
  const buyManual=!paid&&buyKey?d.shoppingBuyQuantities?.[wk]?.[buyKey]:null;
  const adjustment=!paid&&(buyManual||d.shoppingQuantities?.[wk]?.[identity]);
  const counts=item.uses.map(use=>use.purchaseCount);
  const counted=counts.every(Number.isFinite)&&item.habitualProduct?.purchaseUnit;
  return {...item,identity,buyKey,buyManual,adjustment,recipeNeeds:[need],recipePaid:paid,recipeRecalculated:true,
   ...(counted?{required:counts.reduce((sum,n)=>sum+n,0),unit:counted}:{}),
   legacyRecipeReceipt:previous.signature===undefined,recipePurchaseExcluded:d.shoppingExcluded?.[wk]?.[item.identity]&&
    d.shoppingExcluded[wk][item.identity].reason!=='purchased'};
 });
}
function productOf(d,item){
 return root.BazarFamilyShopping.officialPurchase(d,item);
}
function matches(d,item){
 const product=productOf(d,item);
 const linked=new Set(item.replacementStockIds||[]);
 if(item.replacementTarget?.startsWith('stock:'))linked.add(item.replacementTarget.slice(6));
 return (d.inventory?.items||[]).filter(row=>{
  const reference=root.BazarFamilyShopping.officialStock(d,row);
  const same=product?reference?.id===product.id:!reference&&(item.stockRowId?item.stockRowId===row.id:linked.has(row.id)||
   root.BazarStockRooms.key(row.name)===root.BazarStockRooms.key(item.name));
  return same&&compatiblePackage(row,product,item);
 });
}
function compatiblePackage(row,product,item){
 if(row.quantity===0)return true;
 if(row.quantity>0&&!root.BazarPurchaseStock.countDetails(row,product).confirmed)return false;
 return root.BazarCatalogueFamille.sameStockPackage(row,product,item.purchaseDisplay?.format);
}
function defaults(d,item,row){
 const product=productOf(d,item);
 const commercialUnit=root.BazarCatalogueFamille.stockUnit(product);
 const from=item.purchaseDisplay?.unit||commercialUnit||(!root.BazarRecipeMeasures.isCulinaryUnit(item.unit)?item.unit:'');
 const countUnit=row&&row.quantity!==0?root.BazarPurchaseStock.unitOf(row,product):'';
 const unit=countUnit||commercialUnit||from||'';
 const quantity=item.purchaseDisplay?item.purchaseDisplay.quantity:item.purchase;
 const source=root.BazarPurchaseStock.catalogueCountUnit(from,product);
 const converted=source===unit?quantity:root.BazarCoursesOrganisation.convert(quantity,source,unit,product,row?.quantity===0?null:row,root.BazarStockTools,item.uses?.[0]?.ingredientName||item.name);
 return {unit,quantity:Number.isFinite(converted)&&converted>0?converted:null};
}
function validate(d,wk,items,choices){
 const todo=pending(d,wk,items);
 if(!todo.length)return 0;
 const tables=d.familyShopping?.stockRooms?.tables||[];
 const seen=new Set();
 const plans=todo.map(item=>{
  if(seen.has(item.identity))throw Error('Cette ligne est déjà dans le caddie.');
  seen.add(item.identity);
  const prior=receipt(d,wk,item);
  if(prior?.applied)return {item,prior}; // Purchases recorded by the previous version.
  const choice=choices[item.identity];
  if(!choice)throw Error('Précise le rangement et la quantité de '+item.name+'.');
  const candidates=matches(d,item);
  let row=choice.stockId?candidates.find(r=>r.id===choice.stockId):null;
  if(choice.stockId&&!row)throw Error('La ligne de Stock de '+item.name+' a changé. Vérifie son comptage ou son rangement.');
  const product=productOf(d,item);
  const table=tables.find(t=>t.id===(row?.tableId||choice.tableId)&&!t.deletedAt);
  if(!row&&table){
   const inTable=candidates.filter(r=>r.tableId===table.id);
   if(inTable.length>1)throw Error('Choisis la ligne de Stock correspondant à '+item.name+'.');
   row=inTable[0]||null;
   if(!row&&product&&(d.inventory?.items||[]).some(r=>r.tableId===table.id&&root.BazarFamilyShopping.officialStock(d,r)?.id===product.id))throw Error('Vérifie le comptage existant de '+item.name+' dans ce tableau.');
  }
  if(!table)throw Error('Choisis un tableau de rangement pour '+item.name+'.');
  const unit=String(choice.unit||'').trim(),quantity=choice.quantity;
  if(!Number.isFinite(quantity)||quantity<=0||!unit||(!['mass','volume'].includes(root.BazarStockTools.unitInfo(unit)[0])&&!Number.isSafeInteger(quantity)))throw Error('Précise la quantité achetée et son unité pour '+item.name+'.');
  const stockUnit=row||product?defaults(d,item,row).unit:'';
  if(stockUnit&&root.BazarAutomaticRestock.norm(stockUnit)!==root.BazarAutomaticRestock.norm(unit))throw Error('Exprime la quantité de '+item.name+' dans l’unité du Stock : '+stockUnit+'.');
  const current=row?(Number.isFinite(row.quantity)?row.quantity:choice.current):0;
  if(!Number.isFinite(current)||current<0)throw Error('Précise le stock actuel de '+item.name+' avant cet achat.');
  return {item,prior,row,table,unit,quantity,current,product};
 });
 // Validate every line before changing any quantity.
 for(const plan of plans){
  const {item,prior,table,unit,quantity,current,product}=plan;
  d.shoppingStockReceipts??={};d.shoppingStockReceipts[wk]??={};
  const order=orderKey(item);
  if(order){
   // A concurrent checkout of this order must touch the same shared cell.
   d.shoppingOrderCheckouts??={};
   d.shoppingOrderCheckouts[order]=JSON.stringify([wk,item.identity]);
  }
  if(prior?.applied){prior.finalized=true;close(d,wk,item);continue;}
  let row=plan.row;
  if(!row){
   const category=d.inventory.categories.find(c=>root.BazarStockRooms.key(c.name)===root.BazarStockRooms.key(item.family||''))||d.inventory.categories[0];
   row={id:'stock-achat:'+encodeURIComponent(JSON.stringify([wk,item.identity])),key:'ingredient-achat:'+encodeURIComponent(JSON.stringify([wk,item.identity])),name:product?.name||item.name,
    categoryId:category?.id,tableId:table.id,locationId:table.locationId,quantity:0,unit,format:'',legacyKeys:[],links:[]};
   if(product)row.catalogId=product.id;
   const shown=item.purchaseDisplay,organ=root.BazarCatalogueFamille;
   const format=product?root.BazarCatalogueFamille.commercialFields(product).purchaseFormat:shown?.format;
   const pack=format&&organ?.packSize(format);
   if(format&&root.BazarAutomaticRestock.norm(unit)===root.BazarAutomaticRestock.norm(product?root.BazarCatalogueFamille.stockUnit(product):shown?.unit)){row.format=format;if(pack)row.packSize=pack;}
   d.inventory.items.push(row);
  }
  // Several purchase lines may legitimately feed the same inventory row.
  if(row.quantity===0&&product&&root.BazarAutomaticRestock.norm(unit)===root.BazarAutomaticRestock.norm(root.BazarCatalogueFamille.stockUnit(product))){
   root.BazarCatalogueFamille.setStockCount(row,0,product);delete row.stockCountReview;
  }
  row.quantity=(Number.isFinite(row.quantity)?row.quantity:current)+quantity;
  if(!root.BazarPurchaseStock.unitOf(row,product))row.unit=unit;
  d.shoppingStockReceipts[wk][item.identity]={...prior,applied:true,finalized:true,stockId:row.id,quantity,unit,
   ...(item.recipeNeeds?.length?{recipeNeeds:item.recipeNeeds}:{})};
  close(d,wk,item);
 }
 return plans.length;
}
function close(d,wk,item){
 const receipt=d.shoppingStockReceipts[wk][item.identity];
 const coordinated=[...new Set([...(receipt.coordinatedIds||[]),...(item.coordinatedIds||[])])];
 if(coordinated.length)receipt.coordinatedIds=coordinated;
 d.shoppingExcluded??={};d.shoppingExcluded[wk]??={};
 for(const id of coordinated)d.shoppingExcluded[wk][id]={reason:'purchased',by:item.identity};
 if(d.shoppingCaddie?.[wk])delete d.shoppingCaddie[wk][item.identity];
}
const api={receipt,settled,listed,pending,recipeLines,productOf,matches,defaults,validate};
root.BazarCourseCheckout=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
