import {changes,equal,inflate,merge} from './records.mjs?v=synchronisation-comparaison-1';

const restoredFields=new Set(['shoppingCaddie','shoppingStockReceipts','shoppingQuantities','shoppingBuyQuantities','shoppingWeeklyDestinations']);
const complete=receipt=>receipt?.finalized===true||Boolean(receipt?.applied&&receipt.stockId);
function manualKey(identity){
 try{const source=JSON.parse(identity)[0];return typeof source==='string'&&source.startsWith('manual:')?source.slice(7):null;}catch{return null;}
}
function paidOrders(data){
 const paid=new Map();
 for(const [week,receipts] of Object.entries(data.shoppingStockReceipts||{})){
  for(const [identity,receipt] of Object.entries(receipts)){
   const key=manualKey(identity);
   if(key&&complete(receipt)&&(!paid.has(key)||paid.get(key)>week))paid.set(key,week);
  }
 }
 return paid;
}
const isOrder=row=>row?.oneOff===true||Boolean(row?.automaticRestock);
const withoutWeek=({shoppingWeek,...row})=>row;

// Rebase a stale automatic carry-over against the shared checkout ledger.
export function mergeRemote(base,local,remote){
 const delta=changes(base,local);
 if(!delta.some(c=>/^\["(?:manualShopping|shoppingStockReceipts|weeklyRecipeAwards)"/.test(c.key)))return {...merge(base,local,remote),recovered:false};
 const before=inflate(base),ours=inflate(local),shared=inflate(remote);
 const paid=paidOrders(shared),localPaid=paidOrders(ours);
 const pending=new Map(),carried=new Map(),restored=new Map(local);
 const mergeBase=new Map(base),positionOnly=new Set();
 const duplicate=delta.find(c=>{
  const [field,week,identity]=JSON.parse(c.key);
  const key=manualKey(identity);
  return field==='shoppingStockReceipts'&&key&&paid.has(key)&&complete(ours.shoppingStockReceipts?.[week]?.[identity])&&
   !complete(before.shoppingStockReceipts?.[week]?.[identity])&&!complete(shared.shoppingStockReceipts?.[week]?.[identity])&&
   [ours,shared].some(data=>data.manualShopping?.some(row=>row.key===key&&isOrder(row)));
 });
 if(duplicate)return {cells:remote,conflicts:[{key:duplicate.key,reason:'duplicate-purchase'}],recovered:false};
 const previous=new Map((before.manualShopping||[]).filter(isOrder).map(row=>[row.key,row]));
 for(const row of ours.manualShopping||[]){
  const old=previous.get(row.key),purchased=paid.get(row.key);
  if(!old||!isOrder(row)||row.shoppingWeek<=old.shoppingWeek||
     localPaid.has(row.key)||!equal(withoutWeek(row),withoutWeek(old)))continue;
  if(purchased&&purchased<row.shoppingWeek)pending.set(row.key,{from:old.shoppingWeek,to:row.shoppingWeek});
  else if(!purchased)carried.set(row.key,{from:old.shoppingWeek,to:row.shoppingWeek});
 }
 const sameAwardInputs=equal(ours.plans,before.plans)&&equal(ours.feedback,before.feedback)&&equal(ours.recipes,before.recipes);
 for(const change of delta){
  const [field,week,identity]=JSON.parse(change.key);
  let ignore=false;
  if(field==='manualShopping'){
   const order=(local.get(change.key)||base.get(change.key))?.value;
   const move=order&&pending.get(order.key);
   const other=remote.get(change.key)?.value;
   const carry=carried.get(order?.key);
   if(carry&&change.deleted&&order.shoppingWeek===carry.from&&equal(order,other)&&
      base.get(change.key).index!==remote.get(change.key).index){
    // Removing an old week entry during carry-over can race with a position-only
    // change caused by adding or removing unrelated purchases on another device.
    mergeBase.set(change.key,remote.get(change.key));
    positionOnly.add(change.key);
   }
   ignore=Boolean(move&&[move.from,move.to].includes(order.shoppingWeek))||
    Boolean(isOrder(order)&&other&&equal(local.get(change.key)?.value,other));
  }else if(field==='automaticRestock'){
   const old=before.automaticRestock?.[week],order=ours.automaticRestock?.[week],move=pending.get(order?.key);
   ignore=Boolean(move&&old?.key===order.key&&['week','identity'].includes(identity));
  }else if(field==='weeklyRecipeAwards'){
   // An archive generated from unchanged local inputs cannot supersede a shared archive.
   ignore=sameAwardInputs&&!before.weeklyRecipeAwards?.[week]&&Boolean(shared.weeklyRecipeAwards?.[week]);
  }else if(restoredFields.has(field)&&identity){
   const order=manualKey(identity)||ours[field]?.[week]?.[identity]?.item?.key||before[field]?.[week]?.[identity]?.item?.key;
   const move=pending.get(order);
   ignore=Boolean(move&&[move.from,move.to].includes(week));
  }
  if(ignore){if(base.has(change.key))restored.set(change.key,base.get(change.key));else restored.delete(change.key);}
 }
 return {...merge(mergeBase,restored,remote),positionOnly,recovered:delta.some(c=>!equal(restored.get(c.key),local.get(c.key)))};
}
