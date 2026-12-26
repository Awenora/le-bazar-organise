/* Uses the existing save, shopping and receipt paths; never changes a Stock table. */
(function(){'use strict';
 const model=window.BazarAutomaticRestock;
 const beforeItems=shoppingItems;
 shoppingItems=function(){return beforeItems().map(item=>{
  if(!item.automaticRestock){
   if(!item.restockPresentation)return item;
   const catalogue=familyShop.officialPurchase(data,item,stockTools);
   if(!catalogue)return item;
   const {purchaseFormat}=window.BazarCatalogueFamille.commercialFields(catalogue);
   const unit=model.packageUnit(item.purchaseDisplay?.unit||item.unit,catalogue);
   return {...item,purchaseDisplay:{...item.purchaseDisplay,quantity:item.purchaseDisplay?item.purchaseDisplay.quantity:item.purchase,unit,format:purchaseFormat||item.purchaseDisplay?.format||''}};
  }
  const p=data.shoppingCatalog.find(p=>p.id===item.automaticRestock.catalogId);
  if(!p)return item;
  const catalogue=familyShop.officialReference(data,p.id),details=window.BazarCommercialCourses.describe(catalogue);
  const current=catalogue||p,config=current.restock;
  const order=config?.mode==='automatic'&&config.quantity>0?model.purchaseSettings(current,catalogue):null;
  const override=item.buyManual||item.adjustment?.stockPurchaseOverride&&item.adjustment;
  const saved=item.adjustment||item.purchaseDisplay;
  const pending=override||(!order&&config?.mode!=='automatic'?saved:null);
  const unresolved=!!catalogue&&config?.mode==='automatic'&&!order&&!override;
  const unit=model.packageUnit(pending?.unit,catalogue)||order?.unit||window.BazarCatalogueFamille.stockUnit(catalogue)||config?.unit||'';
  const quantity=unresolved?null:pending?.quantity??order?.quantity??p.restock?.quantity;
  return {...item,catalogId:catalogue?.id||p.id,name:catalogue?.name||p.name,
   ...(unresolved?{purchase:null,purchaseNeedsInput:true,courseNote:'Quantité Restock à confirmer en '+unit+' : l’ancien réglage est en '+(config?.unit||'inconnue')+'.'}:{}),
   purchaseDisplay:{...item.purchaseDisplay,quantity,unit,format:details.pack,brand:catalogue?.brand||''}};
 });};
 function itemsFor(wk){const priorPage=page,priorWeek=week,offset=data.shoppingWeekOffset;page='Courses';week=new Date(wk+'T12:00:00');const beforeCoursesWeek=coursesWeek;coursesWeek=()=>week;try{return window.BazarPurchaseCircuits?BazarPurchaseCircuits.all(()=>shoppingItems()):shoppingItems();}finally{coursesWeek=beforeCoursesWeek;page=priorPage;week=priorWeek;if(offset===undefined)delete data.shoppingWeekOffset;else data.shoppingWeekOffset=offset;}}
 const parisDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
 function currentWeek(){const parts=parisDate.format(new Date());return datekey(monday(new Date(parts+'T12:00:00')));}
 let reconciling=false;const issues=new Map();
 function reportIssue(p,info){if(info.incompatible||info.blocked){const card=familyShop.officialReference(data,p.id);issues.set(p.id,{name:card?.name||p.name,courseNote:info.reason,catalogId:card?.id});}}
 model.review=()=>[...issues.values()];
 const waitingForSharedData=()=>{const cloud=window.BazarCloud;return cloud&&(!cloud.maintenanceReady||cloud.engine.state.conflicts.length);};
 function reconcile(wk,stockCardId){
  if(reconciling||visualEditSession||waitingForSharedData())return false;
  reconciling=true;
  if(stockCardId===undefined)issues.clear();else issues.delete(stockCardId);
  const items=new Map();
  const invalidate=()=>{items.clear();window.invalidateCourseReadCache?.();};
  try{return familyShop.withProductReadCache(()=>model.reconcile(data,wk,{
   items:week=>{if(!items.has(week))items.set(week,itemsFor(week));return items.get(week);},
   product:familyProduct,issue:reportIssue,invalidate,stockCardId,
   quantity:(week,item,n,unit)=>{
    if(item.habitualProduct&&item.buyKey)habitualTools.setBuy(data,week,item,n,stockTools,unit);
    else courseList.setQuantity(data,week,item,n,stockTools,unit);
    invalidate();
   }
  }));}finally{reconciling=false;}
 }
 let checkedData,checkedWeek;
 function invalidate(){checkedData=undefined;}
 model.invalidate=invalidate;
 // The count or manual request is saved locally through the usual transaction.
 // Only the affected renewal needs checking after a complete pass for this week.
 let stockEdit;
 model.withStockEdit=(id,change)=>{
  const prior=stockEdit;stockEdit=id;
  try{return change();}finally{stockEdit=prior;}
 };
 function markChecked(wk){checkedData=data;checkedWeek=wk;}
 const beforeSave=save;
 save=function(){
  if(reconciling||visualEditSession||waitingForSharedData())return beforeSave();
  const wk=currentWeek();
  const scoped=stockEdit!==undefined&&checkedData===data&&checkedWeek===wk;
  invalidate();
  if(!scoped||stockEdit!==null)reconcile(wk,scoped?stockEdit:undefined);
  const saved=beforeSave();
  if(saved)markChecked(wk);
  return saved;
 };
 const beforeRender=render;
 render=function(){
  // Data edits go through save; the cloud bridge invalidates after applying remote data.
  const wk=currentWeek();
  if(!reconciling&&!visualEditSession&&!waitingForSharedData()&&(checkedData!==data||checkedWeek!==wk)){
   const changed=reconcile(wk);
   if(!changed||beforeSave())markChecked(wk);
  }
  return beforeRender();
 };
 // The origin is available without another label, column or button in product rows.
 const beforeShopping=shopping;shopping=function(){beforeShopping();const state=data.automaticRestock||{},items=shoppingItems();document.querySelectorAll('[data-course-index]').forEach(el=>{const item=items[Number(el.dataset.courseIndex)];if(item&&(item.automaticRestock||Object.values(state).some(r=>r.identity===item.identity)))el.title='Restock · réapprovisionnement automatique';});};
 if(!courseUndoFields.includes('automaticRestock'))courseUndoFields.push('automaticRestock');
 if(!courseUndoFields.includes('shoppingStockReceipts'))courseUndoFields.push('shoppingStockReceipts');
 coursesUndoBaseline=courseUndoState();
})();
