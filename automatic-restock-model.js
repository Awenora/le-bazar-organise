/* Explicit household thresholds. Use verified catalogue measurements for equivalent units. */
(function(root){'use strict';
function norm(u){return String(u||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/s$/,'').replace(/^(piece|unite)$/,'article');}
function unitOf(row,product){return root.BazarPurchaseStock?.unitOf(row,product)||row.unit||'';}
function inspect(data,p){
 const resolver=root.BazarFamilyShopping,commercial=resolver.officialOwner(data,p);
 const rows=(data.inventory?.items||[]).filter(row=>commercial?resolver.officialStock(data,row)?.id===commercial.id:
  row.catalogId===p.id&&!resolver.officialStock(data,row));
 if(!rows.length)return {quantity:null,reason:'Aucune ligne de Stock reliée sans ambiguïté à ce produit.'};
 if(rows.some(i=>i.quantity>0&&(i.stockCountReview||root.BazarCatalogueFamille.conflictingStockMeasurement(i))))return {quantity:null,reason:'Une quantité du Stock reste à confirmer.',incompatible:true};
 if(rows.some(i=>!Number.isFinite(i.quantity)||i.quantity<0))return {quantity:null,reason:'Quantité en Stock inconnue : aucun déclenchement automatique.'};
 const official=root.BazarCatalogueFamille?.stockUnit(commercial);
 const content=commercial&&root.BazarCatalogueFamille.commercialFields(commercial).purchaseFormat;
 const recorded=p.restock.unit||unitOf(rows[0],commercial)||official;
 const unit=official&&content&&norm(recorded)===norm(content)?official:root.BazarPurchaseStock.catalogueCountUnit(recorded,commercial);
 const organisation=root.BazarCoursesOrganisation;
 const counts=rows.map(row=>{
  if(row.quantity===0)return 0;
  const stockedUnit=unitOf(row,commercial);
  if(unit&&stockedUnit&&norm(stockedUnit)===norm(unit))return row.quantity;
  const measured=root.BazarCatalogueFamille?.packSize(stockedUnit);
  if(measured&&root.BazarPurchaseStock?.verified(commercial))return organisation?.convert(row.quantity*measured.quantity,measured.unit,unit,commercial,null);
  return organisation?.convert(row.quantity,stockedUnit,unit,commercial,row);
 });
 if(counts.some(n=>!Number.isFinite(n)))return {quantity:null,
  reason:'Stock en '+[...new Set(rows.map(i=>unitOf(i,commercial)||'unité à confirmer'))].join(', ')+' · seuil en '+(unit||'unité à confirmer')+'.',incompatible:true};
 const quantity=counts.reduce((sum,n)=>sum+n,0);
 if(!official||norm(unit)===norm(official))return {quantity,unit};
 const converted=organisation?.convert(p.restock.quantity,unit,official,commercial,null);
 if(!Number.isFinite(converted)||converted<=0)return {quantity:null,reason:'L’unité d’achat reste à confirmer.',incompatible:true};
 const dimension=root.BazarStockTools.unitInfo(official)[0];
 return {quantity,unit,buyUnit:official,buyQuantity:['mass','volume'].includes(dimension)?converted:Math.ceil(converted-1e-8)};
}
function stock(data,p){return inspect(data,p).quantity;}
function destination(data,p){return root.BazarFamilyShopping?.routeFor(data,{catalogId:p.id})||{store:p.store,family:p.family};}
function closed(data,wk,item){return !!(data.shoppingCaddie?.[wk]?.[item.identity]||data.shoppingExcluded?.[wk]?.[item.identity]||(item.sourceKeys||[item.key]).some(k=>data.shoppingHidden?.[wk]?.includes(k)));}
function reconcile(data,wk,api){let changed=false;
 const resolver=root.BazarFamilyShopping,groups=new Map();
 for(const p of data.shoppingCatalog||[]){
  const c=p.restock;
  if(p.active===false||c?.mode!=='automatic'||!destination(data,p).store||!Number.isFinite(c.threshold)||c.threshold<0||!Number.isFinite(c.quantity)||c.quantity<=0)continue;
  const official=resolver.officialOwner(data,p),key=official?.id||p.id;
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
 // Carry only our still-open purchase. Recipe and manual purchases are never moved.
 if(previous&&!previous.adopted&&previous.week<wk){const row=api.items(previous.week).find(i=>(i.sourceKeys||[i.key]).includes(previous.key));const source=(data.manualShopping||[]).find(i=>i.key===previous.key);if(row&&source&&!closed(data,previous.week,row)){
  const oldWeek=previous.week,adjustment=data.shoppingQuantities?.[oldWeek]?.[row.identity];source.shoppingWeek=wk;
  const current=api.items(wk).find(i=>(i.sourceKeys||[i.key]).includes(previous.key));if(current){if(adjustment&&!data.shoppingQuantities?.[wk]?.[current.identity])api.quantity(wk,current,adjustment.quantity,adjustment.unit);previous.week=wk;previous.identity=current.identity;changed=true;}
 }}
 const checked=inspect(data,p),n=checked.quantity;if(n===null){api.issue?.(p,checked);continue;}const route=destination(data,p),unit=checked.buyUnit||checked.unit,buy=checked.buyQuantity??c.quantity;
 if(n>c.threshold){
  if(previous&&!previous.armed){
   const open=previous.week&&previous.key&&api.items(previous.week).find(i=>i.automaticRestock?.catalogId===p.id&&(i.sourceKeys||[i.key]).includes(previous.key));
   if(open&&!closed(data,previous.week,open)&&!open.adjustment?.stockPurchaseOverride&&!open.buyManual){
    data.manualShopping=(data.manualShopping||[]).filter(i=>i.key!==previous.key);
   }
   previous.armed=true;changed=true;
  }
  continue;
 }
 if(previous&&!previous.armed&&!previous.adopted)continue;
 // Only an automatic order can satisfy this circuit. A recipe purchase is separate.
 const weeks=new Set([wk,...(data.manualShopping||[]).map(i=>i.shoppingWeek).filter(Boolean)]);let existing;
 for(const w of weeks){const item=api.items(w).find(i=>i.automaticRestock?.catalogId===p.id&&!closed(data,w,i));if(item){existing={item,week:w};break;}}
 data.automaticRestock??={};const cycle=(previous?.cycle||0)+1;
 if(existing){if(!existing.item.adjustment&&!existing.item.buyManual)api.quantity(existing.week,existing.item,buy,unit);data.automaticRestock[p.id]={cycle:existing.item.automaticRestock.cycle,armed:false,week:existing.week,key:existing.item.key,identity:existing.item.identity,adopted:false};changed=true;continue;}
 const key='automatic-restock:'+p.id+':'+cycle;
 data.manualShopping??=[];if(!data.manualShopping.some(i=>i.key===key))data.manualShopping.push({key,text:official?.name||p.name,catalogId:p.id,shoppingWeek:wk,automaticRestock:{catalogId:p.id,cycle}});
 data.shops??={};data.shops[key]=route.store;data.productFamilies??={};data.productFamilies[key]=route.family||'Sans catégorie';
 const item=api.items(wk).find(i=>(i.sourceKeys||[i.key]).includes(key));if(!item){api.issue?.(p,{blocked:true,reason:'Achat Restock en attente d’affichage ; les autres modifications restent enregistrables.'});continue;}
 api.quantity(wk,item,buy,unit);data.automaticRestock[p.id]={cycle,armed:false,week:wk,key,identity:item.identity,adopted:false};changed=true;
 }
 return changed;
}
const api={norm,inspect,stock,destination,closed,reconcile};root.BazarAutomaticRestock=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
