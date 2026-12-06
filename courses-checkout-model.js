/* Checking selects purchases; checkout records their arrival in the inventory. */
(function(root){'use strict';
function receipt(d,wk,item){return d.shoppingStockReceipts?.[wk]?.[item.identity];}
function manualSource(identity){
 try{const source=JSON.parse(identity)[0];return typeof source==='string'&&source.startsWith('manual:')?source:null;}catch{return null;}
}
function settled(d,wk,item,currentWeek){
 const year=d.shoppingStockReceipts?.[wk]||{},direct=year[item.identity];
 const complete=r=>r?.finalized===true||Boolean(currentWeek&&wk<currentWeek&&r?.applied&&r.stockId);
 if(complete(direct))return true;
 const source=item.manual?manualSource(item.identity):null;
 return Object.entries(year).some(([id,r])=>complete(r)&&((source&&manualSource(id)===source)||r.coordinatedIds?.includes(item.identity)));
}
function listed(d,wk,items){return items.filter(i=>!d.shoppingExcluded?.[wk]?.[i.identity]&&!settled(d,wk,i));}
function pending(d,wk,items){return listed(d,wk,items).filter(i=>d.shoppingCaddie?.[wk]?.[i.identity]);}
function productOf(d,item){
 const product=root.BazarFamilyShopping.productFor(d,item);
 return root.BazarCatalogueReconciliation?.commercial(d,product)||product;
}
function matches(d,item){
 const product=productOf(d,item);
 const linked=new Set(item.replacementStockIds||[]);
 if(item.replacementTarget?.startsWith('stock:'))linked.add(item.replacementTarget.slice(6));
 return (d.inventory?.items||[]).filter(row=>(linked.has(row.id)||(product?
  (row.commercialCatalogId===product.id||productOf(d,row)?.id===product.id):
  root.BazarStockRooms.key(row.name)===root.BazarStockRooms.key(item.name)))&&compatiblePackage(row,product,item));
}
function compatiblePackage(row,product,item){return root.BazarCatalogueFamille?.sameStockPackage(row,product,item.purchaseDisplay?.format)??true;}
function defaults(d,item,row){
 const product=productOf(d,item);
 const unit=row?(root.BazarPurchaseStock.unitOf(row,product)||item.purchaseDisplay?.unit||item.unit||''):(item.purchaseDisplay?.unit||item.unit||'');
 const quantity=item.purchaseDisplay?.quantity??item.purchase;
 const from=item.purchaseDisplay?.unit||item.unit;
 const converted=row?root.BazarCoursesOrganisation.convert(quantity,from,unit,product,row):quantity;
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
  const row=choice.stockId?(d.inventory?.items||[]).find(r=>r.id===choice.stockId):null;
  if(choice.stockId&&!row)throw Error('Ce produit a été retiré du Stock. Rouvre ton caddie.');
  const product=productOf(d,item);
  if(row&&!compatiblePackage(row,product,item))throw Error('Le conditionnement de '+item.name+' diffère du Stock existant. Sélectionne un tableau pour cet achat.');
  const table=tables.find(t=>t.id===(row?.tableId||choice.tableId)&&!t.deletedAt);
  if(!table)throw Error('Choisis un tableau de rangement pour '+item.name+'.');
  const unit=String(choice.unit||'').trim(),quantity=choice.quantity;
  if(!Number.isFinite(quantity)||quantity<=0||!unit||(!['mass','volume'].includes(root.BazarStockTools.unitInfo(unit)[0])&&!Number.isSafeInteger(quantity)))throw Error('Précise la quantité achetée et son unité pour '+item.name+'.');
  const stockUnit=row&&root.BazarPurchaseStock.unitOf(row,product);
  if(stockUnit&&root.BazarAutomaticRestock.norm(stockUnit)!==root.BazarAutomaticRestock.norm(unit))throw Error('Exprime la quantité de '+item.name+' dans l’unité du Stock : '+stockUnit+'.');
  const current=row?(Number.isFinite(row.quantity)?row.quantity:choice.current):0;
  if(!Number.isFinite(current)||current<0)throw Error('Précise le stock actuel de '+item.name+' avant cet achat.');
  return {item,prior,row,table,unit,quantity,current,product};
 });
 // Validate every line before changing any quantity.
 for(const plan of plans){
  const {item,prior,table,unit,quantity,current,product}=plan;
  d.shoppingStockReceipts??={};d.shoppingStockReceipts[wk]??={};
  if(prior?.applied){prior.finalized=true;close(d,wk,item);continue;}
  let row=plan.row;
  if(!row){
   const category=d.inventory.categories.find(c=>root.BazarStockRooms.key(c.name)===root.BazarStockRooms.key(item.family||''))||d.inventory.categories[0];
   row={id:'stock-achat:'+encodeURIComponent(JSON.stringify([wk,item.identity])),key:'ingredient-achat:'+encodeURIComponent(JSON.stringify([wk,item.identity])),name:item.name,
    categoryId:category?.id,tableId:table.id,locationId:table.locationId,quantity:0,unit,format:'',legacyKeys:[],links:[]};
   if(product)row.catalogId=product.id;
   const shown=item.purchaseDisplay,organ=root.BazarCatalogueFamille;
   const format=shown?.format||root.BazarCatalogueFamille?.commercialFields(product||{}).purchaseFormat;
   const pack=format&&organ?.packSize(format);
   if(pack&&root.BazarAutomaticRestock.norm(unit)===root.BazarAutomaticRestock.norm(shown?.unit||root.BazarCommercialCourses?.purchaseUnit(root.BazarCommercialCourses.describe(product)))){row.format=format;row.packSize=pack;}
   d.inventory.items.push(row);
  }
  // Several purchase lines may legitimately feed the same inventory row.
  row.quantity=(Number.isFinite(row.quantity)?row.quantity:current)+quantity;
  if(!root.BazarPurchaseStock.unitOf(row,product))row.unit=unit;
  d.shoppingStockReceipts[wk][item.identity]={...prior,applied:true,finalized:true,stockId:row.id,quantity,unit};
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
const api={receipt,settled,listed,pending,matches,defaults,validate};
root.BazarCourseCheckout=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
