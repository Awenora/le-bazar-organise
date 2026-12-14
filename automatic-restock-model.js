/* Explicit household thresholds. Use verified catalogue measurements for equivalent units. */
(function(root){'use strict';
function norm(u){return String(u||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/s$/,'').replace(/^(piece|unite)$/,'article');}
function unitOf(row,product){return root.BazarPurchaseStock?.unitOf(row,product)||row.unit||'';}
function packageUnit(recorded,commercial){
 const catalogue=root.BazarCatalogueFamille,official=catalogue.stockUnit(commercial);
 const content=commercial&&catalogue.commercialFields(commercial).purchaseFormat;
 const recordedSize=catalogue.packSize(recorded),contentSize=catalogue.packSize(content);
 const sameSize=recordedSize&&contentSize&&root.BazarStockTools.quantityIn(recordedSize,contentSize.unit)===contentSize.quantity;
 return official&&content&&(norm(recorded)===norm(content)||sameSize)?official:root.BazarPurchaseStock.catalogueCountUnit(recorded,commercial);
}
function purchaseSettings(p,commercial,fallback){
 const official=root.BazarCatalogueFamille.stockUnit(commercial);
 const unit=packageUnit(p.restock.unit||fallback||official,commercial);
 if(!official||norm(unit)===norm(official))return {unit,quantity:p.restock.quantity};
 const converted=root.BazarCoursesOrganisation.convert(p.restock.quantity,unit,official,commercial,null);
 if(!Number.isFinite(converted)||converted<=0)return null;
 const dimension=root.BazarStockTools.unitInfo(official)[0];
 return {unit:official,quantity:['mass','volume'].includes(dimension)?converted:Math.ceil(converted-1e-8)};
}
function inspect(data,p){
 const resolver=root.BazarFamilyShopping,commercial=resolver.officialReference(data,p.id);
 const rows=(data.inventory?.items||[]).filter(row=>commercial?resolver.officialStock(data,row)?.id===commercial.id:
  row.catalogId===p.id&&!resolver.officialStock(data,row));
 if(!rows.length)return {quantity:null,reason:'Aucune ligne de Stock reliée sans ambiguïté à ce produit.'};
 const fallback=rows.map(row=>unitOf(row,commercial)).find(Boolean);
 const unit=packageUnit(p.restock.unit||fallback||root.BazarCatalogueFamille.stockUnit(commercial),commercial);
 const organisation=root.BazarCoursesOrganisation;
 const counts=rows.map(row=>{
  if(row.quantity===0)return 0;
  if(!Number.isFinite(row.quantity)||row.quantity<0||row.stockCountReview||root.BazarCatalogueFamille.conflictingStockMeasurement(row))return null;
  const stockedUnit=unitOf(row,commercial);
  if(unit&&stockedUnit&&norm(stockedUnit)===norm(unit))return row.quantity;
  const measured=root.BazarCatalogueFamille?.packSize(stockedUnit);
  if(measured&&root.BazarPurchaseStock?.verified(commercial))return organisation?.convert(row.quantity*measured.quantity,measured.unit,unit,commercial,null);
  return organisation?.convert(row.quantity,stockedUnit,unit,commercial,row);
 });
 const quantity=counts.filter(Number.isFinite).reduce((sum,n)=>sum+n,0);
 if(quantity>p.restock.threshold)return {quantity,unit};
 if(counts.some(n=>!Number.isFinite(n)))return {quantity:null,reason:'Le Stock connu ne suffit pas à décider du renouvellement. Confirme la quantité et le format réellement comptés dans le Stock.',incompatible:true};
 const order=purchaseSettings(p,commercial,fallback);
 if(!order)return {quantity:null,reason:'L’unité du réglage (« '+unit+' ») et le conditionnement du Catalogue (« '+root.BazarCatalogueFamille.stockUnit(commercial)+' ») diffèrent. Confirme ce que représente le comptage existant, puis enregistre le seuil et l’achat dans l’unité du Catalogue.',incompatible:true};
 return norm(order.unit)===norm(unit)?{quantity,unit}:{quantity,unit,buyUnit:order.unit,buyQuantity:order.quantity};
}
function stock(data,p){return inspect(data,p).quantity;}
function destination(data,p){return root.BazarFamilyShopping?.routeFor(data,{catalogId:p.id})||{store:p.store,family:p.family};}
function omitted(data,wk,item){
 return !!data.shoppingExcluded?.[wk]?.[item.identity]||(item.sourceKeys||[item.key]).some(k=>data.shoppingHidden?.[wk]?.includes(k));
}
function closed(data,wk,item){return !!data.shoppingCaddie?.[wk]?.[item.identity]||omitted(data,wk,item);}
function received(data,wk,item,currentWeek){
 const receipt=data.shoppingStockReceipts?.[wk]?.[item.identity];
 return receipt?.applied||receipt?.finalized||root.BazarCourseCheckout?.settled(data,wk,item,currentWeek);
}
function carry(data,wk,previous,api){
 if(!previous?.week||previous.adopted||previous.week>=wk)return false;
 const oldWeek=previous.week,hasSource=item=>(item.sourceKeys||[item.key]).includes(previous.key);
 const row=api.items(oldWeek).find(hasSource),source=(data.manualShopping||[]).find(i=>i.key===previous.key);
 if(!row||!source||omitted(data,oldWeek,row)||received(data,oldWeek,row,wk))return false;
 const marked=!!data.shoppingCaddie?.[oldWeek]?.[row.identity];
 const oneOff=source.oneOff===true&&!source.automaticRestock;
 const oldBuy=oneOff&&row.buyKey?data.shoppingBuyQuantities?.[oldWeek]?.[row.buyKey]:null;
 const adjustment=oldBuy||data.shoppingQuantities?.[oldWeek]?.[row.identity]||(oneOff?row.adjustment:null),sourceWeek=source.shoppingWeek;
 source.shoppingWeek=wk;
 api.invalidate?.();
 const current=api.items(wk).find(hasSource);
 if(!current){source.shoppingWeek=sourceWeek;api.invalidate?.();return false;}
 const selectedQuantity=data.shoppingQuantities?.[wk]?.[current.identity]||(oneOff&&current.buyKey&&data.shoppingBuyQuantities?.[wk]?.[current.buyKey]);
 if(marked){
  const list=root.BazarCoursesList;
  list.setChecked(data,oldWeek,row,false);
  // Carry the selected purchase, not the old week's recipe coverage.
  list.setChecked(data,wk,{identity:current.identity},true);
  const quantity=row.purchaseDisplay?.quantity??adjustment?.quantity??row.purchase;
  const unit=row.purchaseDisplay?.unit||adjustment?.unit||row.unit;
  if(Number.isFinite(quantity)&&!selectedQuantity){
   api.quantity(wk,current,quantity,unit);
   const moved=data.shoppingQuantities?.[wk]?.[current.identity];
   if(moved)moved.stockPurchaseOverride=true;
  }
  if(adjustment)list.automatic(data,oldWeek,row);
 }else if(adjustment&&!selectedQuantity){
  api.quantity(wk,current,adjustment.quantity,adjustment.unit);
 }
 if(oneOff){
  // The old week's manual override must not recreate a second, orphaned line.
  root.BazarCoursesList.automatic(data,oldWeek,row);
  if(oldBuy)delete data.shoppingBuyQuantities[oldWeek][row.buyKey];
  const destinations=data.shoppingWeeklyDestinations,selected=destinations?.[oldWeek]?.[row.identity];
  if(selected){
   destinations[wk]??={};
   destinations[wk][current.identity]??=selected;
   delete destinations[oldWeek][row.identity];
  }
 }
 previous.week=wk;previous.identity=current.identity;
 api.invalidate?.();
 return true;
}
function reconcile(data,wk,api){let changed=false;
 // Start with the week immediately before the first rollout. Older one-offs
 // may be purchases made before the family used checkout consistently.
 const firstWeek='2026-12-07';
 const pendingOneOffs=(data.manualShopping||[]).filter(row=>row.oneOff===true&&!row.automaticRestock&&
  row.shoppingWeek>=firstWeek&&row.shoppingWeek<wk);
 for(const row of pendingOneOffs){
  if(carry(data,wk,{week:row.shoppingWeek,key:row.key},api))changed=true;
 }
 const resolver=root.BazarFamilyShopping,groups=new Map();
 for(const p of data.shoppingCatalog||[]){
  const c=p.restock;
  if(p.active===false||c?.mode!=='automatic'||!destination(data,p).store||!Number.isFinite(c.threshold)||c.threshold<0||!Number.isFinite(c.quantity)||c.quantity<=0)continue;
  const official=resolver.officialReference(data,p.id),key=official?.id||p.id;
  if(!groups.has(key))groups.set(key,{official,rules:[]});
  groups.get(key).rules.push(p);
 }
 for(const {official,rules} of groups.values()){
 const direct=rules.find(p=>p.id===official?.id);
 if(!direct&&rules.length>1){
  const settings=new Set(rules.map(p=>JSON.stringify([p.restock.threshold,p.restock.quantity,norm(p.restock.unit)])));
  if(settings.size>1){api.issue?.(rules[0],{incompatible:true,reason:'Plusieurs réglages Restock existent pour cette référence.'});continue;}
 }
 const p=direct||rules.find(p=>data.automaticRestock?.[p.id])||rules[0],c=p.restock,previous=data.automaticRestock?.[p.id];
 if(carry(data,wk,previous,api))changed=true;
 const checked=inspect(data,p),n=checked.quantity;if(n===null){api.issue?.(p,checked);continue;}const route=destination(data,p),unit=checked.buyUnit||checked.unit,buy=checked.buyQuantity??c.quantity;
 if(n>c.threshold){
  if(previous&&!previous.armed){
   const open=previous.week&&previous.key&&api.items(previous.week).find(i=>i.automaticRestock?.catalogId===p.id&&(i.sourceKeys||[i.key]).includes(previous.key));
   if(open&&!closed(data,previous.week,open)&&!open.adjustment?.stockPurchaseOverride&&!open.buyManual){
    data.manualShopping=(data.manualShopping||[]).filter(i=>i.key!==previous.key);
    api.invalidate?.();
   }
   previous.armed=true;changed=true;
  }
  continue;
 }
 if(previous&&!previous.armed&&!previous.adopted)continue;
 // Only an automatic order can satisfy this circuit. A recipe purchase is separate.
 const weeks=new Set([wk,...(data.manualShopping||[]).map(i=>i.shoppingWeek).filter(Boolean)]);let existing;
 for(const w of weeks){
  const item=api.items(w).find(i=>i.automaticRestock?.catalogId===p.id&&
   (!closed(data,w,i)||w===wk&&previous?.key===i.key&&!omitted(data,w,i)&&!received(data,w,i,wk)));
  if(item){existing={item,week:w};break;}
 }
 data.automaticRestock??={};const cycle=(previous?.cycle||0)+1;
 if(existing){if(!closed(data,existing.week,existing.item)&&!existing.item.adjustment&&!existing.item.buyManual)api.quantity(existing.week,existing.item,buy,unit);data.automaticRestock[p.id]={cycle:existing.item.automaticRestock.cycle,armed:false,week:existing.week,key:existing.item.key,identity:existing.item.identity,adopted:false};changed=true;continue;}
 const key='automatic-restock:'+p.id+':'+cycle;
 data.manualShopping??=[];if(!data.manualShopping.some(i=>i.key===key))data.manualShopping.push({key,text:official?.name||p.name,catalogId:p.id,shoppingWeek:wk,automaticRestock:{catalogId:p.id,cycle}});
 data.shops??={};data.shops[key]=route.store;data.productFamilies??={};data.productFamilies[key]=route.family||'Sans catégorie';
 api.invalidate?.();
 const item=api.items(wk).find(i=>(i.sourceKeys||[i.key]).includes(key));if(!item){api.issue?.(p,{blocked:true,reason:'Achat Restock en attente d’affichage ; les autres modifications restent enregistrables.'});continue;}
 api.quantity(wk,item,buy,unit);data.automaticRestock[p.id]={cycle,armed:false,week:wk,key,identity:item.identity,adopted:false};changed=true;
 }
 return changed;
}
const api={norm,inspect,packageUnit,purchaseSettings,stock,destination,closed,reconcile};root.BazarAutomaticRestock=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
