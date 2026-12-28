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

const carryFields=new Set(['manualShopping','automaticRestock','shoppingExcluded',...restoredFields]);

// Keep all changes for each carried order together, including both weeks and
// the associated quantity, selection and receipt. Shared parent markers may
// be sent with the first group that needs them.
export function carryOverBatch(base,local,diff,limit){
 const before=inflate(base),after=inflate(local);
 const paid=paidOrders(before),localPaid=paidOrders(after);
 const byOrder=rows=>{
  const result=new Map();
  for(const row of rows||[]){
   if(!result.has(row.key))result.set(row.key,[]);
   result.get(row.key).push(row);
  }
  return result;
 };
 const oldByKey=byOrder(before.manualShopping),newByKey=byOrder(after.manualShopping);
 const groups=new Map();
 for(const [key,orders] of newByKey){
  const [next]=orders,previous=oldByKey.get(key);
  if(orders.length!==1||!isOrder(next)||!previous?.length||paid.has(key)||localPaid.has(key))continue;
  if(previous.every(row=>isOrder(row)&&row.shoppingWeek<next.shoppingWeek&&equal(withoutWeek(row),withoutWeek(next)))){
   groups.set(key,[]);
  }
 }
 if(!groups.size)return [];
 const parents=new Map(),unresolved=new Set();
 for(const change of diff){
  const path=JSON.parse(change.key),[field,id,identity]=path;
  if(!carryFields.has(field))continue;
  let order;
  if(field==='manualShopping'&&id)order=(local.get(change.key)||base.get(change.key))?.value?.key;
  else if(field==='automaticRestock'&&id){
   const old=before.automaticRestock?.[id]?.key,next=after.automaticRestock?.[id]?.key;
   if(old&&old===next)order=next;
   else {unresolved.add(old);unresolved.add(next);}
  }else if(identity)order=manualKey(identity);
  if(order){
   groups.get(order)?.push(change);
  }else if(path.length<=2){
   if(change.deleted||base.has(change.key)||!['object','keyed-array'].includes(change.value?.kind))return [];
   parents.set(change.key,change);
  }
 }
 const batch=new Map();
 for(const [key,group] of groups){
  if(unresolved.has(key)||!group.some(change=>JSON.parse(change.key)[0]==='manualShopping'&&change.deleted)||
   !group.some(change=>JSON.parse(change.key)[0]==='manualShopping'&&!change.deleted))continue;
  const include=new Map();
  for(const change of group){
   const path=JSON.parse(change.key);
   for(let length=1;length<path.length;length++){
    const parent=JSON.stringify(path.slice(0,length));
    if(parents.has(parent))include.set(parent,parents.get(parent));
   }
   include.set(change.key,change);
  }
  if(new Set([...batch.keys(),...include.keys()]).size>limit)continue;
  for(const [id,change] of include)batch.set(id,change);
 }
 return [...batch.values()];
}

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
