/* Stock-specific simplification. Recipe calculation and the three Courses tables are untouched. */
function stockSimpleModal(html){familyModal(html);const d=$('#dialog');d.classList.add('sr-simple-dialog');d.addEventListener('close',()=>d.classList.remove('sr-simple-dialog'),{once:true});}
function stockSimpleProductText(p){return esc(p.name)+(p.brand?' · '+esc(p.brand):'')+(p.purchaseFormat?' · '+esc(p.purchaseFormat):'');}
function stockSimplePurchaseItems(){return familyShop.withProductReadCache(()=>stockTools.withReadCache(familyPurchaseItems));}
function stockSimpleFind(p,items=stockSimplePurchaseItems()){const key='family-catalog:'+p.id,official=familyShop.officialReference(data,p.id);return items.find(i=>!i.orphan&&((i.sourceKeys||[i.key]).includes(key)||i.catalogId===p.id||i.habitualProduct?.id===p.id||i.replacementTarget==='catalog:'+p.id||Boolean(official&&familyShop.officialPurchase(data,i)?.id===official.id)));}
function stockSimpleDestination(p){const official=familyShop.officialReference(data,p.id);if(official?.store)return official.store;const route=data.shoppingProductRoutes?.['catalog:'+p.id]?.store||data.shops?.['family-catalog:'+p.id]||p.store||'';return route==='À affecter'?'':route;}
const stockSimpleItemsBefore=shoppingItems;
shoppingItems=function(){return stockSimpleItemsBefore().map(item=>{const key=(item.sourceKeys||[item.key]).find(k=>k?.startsWith('family-catalog:')||k?.startsWith('family-purchase:'));if(!key&&!(item.oneOff&&(item.catalogId||item.stockRowId)))return item;const p=familyShop.officialPurchase(data,item);if(!p)return item;return {...item,name:p.name,...(key?{replacementTarget:'catalog:'+p.id}:{}),purchaseDisplay:{...item.purchaseDisplay,quantity:item.adjustment?.quantity??item.buyManual?.quantity??item.purchaseDisplay?.quantity??item.purchase,unit:item.adjustment?.unit||window.BazarCatalogueFamille.stockUnit(p)||item.purchaseDisplay?.unit||item.unit||'',format:p.purchaseFormat||'',brand:p.brand||''}};});};
function stockRoomSetPurchase(p,quantity){
 if(!Number.isFinite(quantity)||quantity<0)return false;
 const destination=p.stockRowId?'Autres':stockSimpleDestination(p);
 if(quantity>0&&!p.restock?.enabled&&!destination){stockSimpleChooseStore(p,quantity);return false;}
 return familyCommit(()=>{
  const state=familyState(),week=datekey(coursesWeek());
  state.stockRequests??={};state.stockRequests[week]??={};
  const ledger=state.stockRequests[week];
  let request=ledger[p.id];
  const items=stockSimplePurchaseItems();
  const bySource=key=>key&&items.find(item=>(item.sourceKeys||[item.key]).includes(key));
  let item=bySource(request?.createdKey)||(!p.stockRowId?stockSimpleFind(p,items):null);
  if(request&&!item&&quantity>0){delete ledger[p.id];request=null;}
  const receipt=request&&data.shoppingStockReceipts?.[week]?.[request.identity];
  if(receipt?.finalized||receipt?.applied){delete ledger[p.id];request=null;item=null;}
  if(quantity===0){
   if(!request)return;
   const field=request.quantityField||'shoppingQuantities';
   const key=request.quantityField&&item?(field==='shoppingBuyQuantities'?item.buyKey:item.identity):request.quantityKey||request.identity;
   const current=data[field]?.[week]?.[key];
   if(stockRoomSamePurchase(current,request.written)){
    if(request.createdKey){
     delete data[field][week][key];
     data.manualShopping=data.manualShopping.filter(row=>row.key!==request.createdKey||row.shoppingWeek!==week);
    }else if(request.previous===undefined)delete data[field][week][key];
    else data[field][week][key]=request.previous;
    if(request.previousRestock===undefined)delete state.restockWeekly?.[week]?.[p.id];
    else {state.restockWeekly??={};state.restockWeekly[week]??={};state.restockWeekly[week][p.id]=request.previousRestock;}
    const visibility=request.visibilityBefore;
    if(visibility){
     for(const [name,value] of [['shoppingExcluded',visibility.excluded],['shoppingCaddie',visibility.checked]]){
      if(value===undefined||data[name]?.[week]?.[request.identity]!==undefined)continue;
      data[name]??={};data[name][week]??={};data[name][week][request.identity]=value;
     }
     if(visibility.hidden?.length){
      data.shoppingHidden??={};data.shoppingHidden[week]=[...new Set([...(data.shoppingHidden[week]||[]),...visibility.hidden])];
     }
    }
   }
   delete ledger[p.id];return;
  }
  let createdKey;
  if(!item&&!request&&p.stockRowId){
   const open=(data.manualShopping||[]).find(row=>row.stockRowId===p.stockRowId&&row.shoppingWeek===week&&bySource(row.key));
   if(open){createdKey=open.key;item=bySource(open.key);}
  }
  if(!item){
   createdKey=familyShop.id('one-off');
   data.manualShopping??=[];
   data.manualShopping.push({key:createdKey,text:p.name,oneOff:true,shoppingWeek:week,
    ...(p.stockRowId?{stockRowId:p.stockRowId}:{catalogId:p.id})});
   data.shops??={};data.shops[createdKey]=destination||'Autres';
   data.productFamilies??={};data.productFamilies[createdKey]=p.family||'Achats ponctuels';
   item=stockSimplePurchaseItems().find(line=>(line.sourceKeys||[line.key]).includes(createdKey));
  }
  if(!item)throw Error('Achat introuvable.');
  const field=item.habitualProduct&&item.buyKey?'shoppingBuyQuantities':'shoppingQuantities';
  const key=field==='shoppingBuyQuantities'?item.buyKey:item.identity;
  const unit=window.BazarCatalogueFamille.stockUnit(p)||p.purchaseUnit||'article';
  if(!request){request={
   createdKey,previous:structuredClone(data[field]?.[week]?.[key]),previousRestock:structuredClone(state.restockWeekly?.[week]?.[p.id]),
   visibilityBefore:{excluded:structuredClone(data.shoppingExcluded?.[week]?.[item.identity]),checked:structuredClone(data.shoppingCaddie?.[week]?.[item.identity]),
    hidden:(item.sourceKeys||[item.key]).filter(k=>data.shoppingHidden?.[week]?.includes(k))}
  };}
  Object.assign(request,{identity:item.identity,quantityField:field,quantityKey:key,quantity,unit});
  ledger[p.id]=request;
  if(data.shoppingExcluded?.[week])delete data.shoppingExcluded[week][item.identity];
  if(data.shoppingCaddie?.[week])delete data.shoppingCaddie[week][item.identity];
  if(data.shoppingHidden?.[week])data.shoppingHidden[week]=data.shoppingHidden[week].filter(k=>!(item.sourceKeys||[item.key]).includes(k));
  const prior=request.previous;
  const compatible=prior?.unit&&BazarCommercialCourses.unitKey(prior.unit)===BazarCommercialCourses.unitKey(unit);
  courseList.setQuantity(data,week,item,compatible?Math.max(quantity,prior.quantity):quantity,stockTools,unit);
  request.written=structuredClone(data[field][week][key]);
  if(p.restock?.enabled){
   state.restockWeekly??={};state.restockWeekly[week]??={};
   state.restockWeekly[week][p.id]={catalogId:p.id,identity:item.identity,ref:familyShop.reference(item),unit};
  }
 },false);
}
function stockSimpleChooseStore(p,n){stockSimpleModal('<h2>Où acheter '+esc(p.name)+' ?</h2><form id="srBuyDestination"><label>Liste<select name="store" required><option value="">Choisir…</option>'+coursesPrimaryStores.map(s=>'<option>'+esc(s)+'</option>').join('')+'</select></label><button>Valider et mémoriser</button><button type="button" data-family-close>Annuler</button></form>');$('#srBuyDestination').onsubmit=e=>{e.preventDefault();const store=new FormData(e.target).get('store');if(!store)return;if(familyCommit(()=>{window.BazarCatalogueFamille.saveCard(data,{...p,store:String(store),storeConfirmed:true},p);familyShop.invalidateProductReadCache();},false)){familyClose();const current=familyShop.officialReference(data,p.id);if(current&&stockRoomSetPurchase(current,n)){document.querySelectorAll('[data-sr-buy]').forEach(el=>{if(el.dataset.srBuy===p.id)el.querySelector('input').value=String(n);});}}};}
/* Catalogue browsing adds physical inventory only after the user submits a blank-quantity form. */
const stockSimpleCatalogueBefore=familyCatalogDialog;
familyCatalogDialog=function(search=''){if(page!=='Réserves')return stockSimpleCatalogueBefore(search);stockSimpleModal('<h2>Catalogue commun</h2><label>Rechercher<input id="srCatalogSearch" type="search" value="'+esc(search)+'" placeholder="Produit, marque…"></label><div id="srCatalogList" class="sr-simple-list"></div><button data-family-close>Fermer</button>');const draw=()=>{const q=familyShop.norm($('#srCatalogSearch').value),rows=data.shoppingCatalog.filter(p=>window.BazarCatalogueFamille.selectable(p)&&familyShop.norm([p.name,p.brand,p.purchaseFormat,p.aliases].join(' ')).includes(q));$('#srCatalogList').innerHTML=rows.slice(0,100).map((r,index)=>'<div class="sr-simple-product"><span>'+stockSimpleProductText(r)+'</span><button type="button" data-sr-catalog-add="'+index+'">Ajouter au Stock</button></div>').join('')+(rows.length>100?'<p>Précisez la recherche pour voir les autres références.</p>':'');$('#srCatalogList').querySelectorAll('[data-sr-catalog-add]').forEach(b=>b.onclick=()=>{stockSimpleAddInventory(rows[Number(b.dataset.srCatalogAdd)]);});};$('#srCatalogSearch').oninput=draw;draw();};
function stockSimpleAddInventory(p,tableId){
 if(!window.BazarCatalogueFamille.selectable(p))return;
 const locations=familyState().locations,tables=stockRoomState().tables.filter(t=>!t.deletedAt);
 const model=window.BazarCatalogueFamille,commercial=window.BazarCommercialCourses,key=model.key;
 const roomMatches=l=>[l.name,stockRoomLocationPresentation(l).name].some(v=>key(v)===key(p.defaultPlace));
 const matches=tables.filter(t=>p.defaultTable&&[t.name,stockRoomStyle(t).title].some(v=>key(v)===key(p.defaultTable))&&
  (!p.defaultPlace||locations.some(l=>l.id===t.locationId&&roomMatches(l))));
 const preferred=tables.find(t=>t.id===tableId)||(matches.length===1?matches[0]:null);
 const rooms=p.defaultPlace?locations.filter(roomMatches):[];
 const location=preferred?.locationId||(rooms.length===1?rooms[0].id:stockRoomLocation().id);
 const details=model.commercialFields(p),unit=model.stockUnit(p)||commercial.purchaseUnit(commercial.describe(p));
 stockSimpleModal('<h2>Ajouter au Stock</h2><p>'+stockSimpleProductText(p)+'</p><form id="srCatalogStockForm">'+
  '<label>Lieu<select name="location" required>'+locations.map(l=>'<option value="'+esc(l.id)+'" '+(l.id===location?'selected':'')+'>'+esc(stockRoomLocationPresentation(l).name)+'</option>').join('')+'</select></label>'+
  '<label>Tableau<select name="table" required></select></label><label>Quantité réellement présente'+(unit?' · '+esc(unit):'')+
  ' (facultative)<input name="quantity" type="number" min="0" step="any" placeholder="À compter"></label><button>Ajouter</button><button type="button" data-family-close>Annuler</button></form>');
 const form=$('#srCatalogStockForm');
 const draw=()=>{form.elements.table.innerHTML='<option value="">Choisir…</option>'+tables.filter(t=>t.locationId===form.elements.location.value).map(t=>'<option value="'+esc(t.id)+'" '+(t.id===preferred?.id?'selected':'')+'>'+esc(stockRoomStyle(t).title||t.name)+'</option>').join('');};
 form.elements.location.onchange=draw;draw();
 if(preferred)form.elements.table.value=preferred.id;
 form.onsubmit=e=>{
  e.preventDefault();
  const values=new FormData(form),t=stockRoomState().tables.find(t=>t.id===values.get('table')&&!t.deletedAt);
  if(!t)return;
  if(familyCommit(()=>{
   const card=data.shoppingCatalog.find(x=>x.id===p.id);
   if(JSON.stringify(card)!==JSON.stringify(p))throw Error('La fiche a changé. Sélectionne à nouveau le produit.');
   const matches=data.inventory.items.filter(i=>i.tableId===t.id&&stockRoomCatalogueProduct(i)?.id===card.id);
   if(matches.length>1)throw Error('Plusieurs lignes de Stock correspondent. Choisis la ligne à modifier dans le tableau.');
   const quantity=values.get('quantity')===''?null:Number(values.get('quantity'));
   const existing=matches[0];
   if(existing){if(quantity!==null)stockRoomSetCount(existing,quantity,card);return;}
   let category=data.inventory.categories.find(c=>c.name===(p.family||'Sans catégorie'));
   if(!category){category={id:familyShop.id('stock-category'),name:p.family||'Sans catégorie'};data.inventory.categories.push(category);}
   const row={id:familyShop.id('stock'),key:familyShop.id('ingredient'),name:card.name,catalogId:card.id,
    categoryId:category.id,locationId:t.locationId,tableId:t.id,links:[],legacyKeys:[]};
   stockRoomSetCount(row,quantity,card);
   data.inventory.items.push(row);
  },false)){
   familyClose();if(page==='Réserves')reserves();else toast('Produit ajouté au Stock.');
  }
 };
}
function stockSimpleTableProduct(tableId,stockId){
 if(!stockId)return stockRoomEdit(null,null,tableId);
 stockSimpleModal('<h2>Rattacher au catalogue</h2><label>Rechercher dans le catalogue<input id="sr-table-product-search" type="search"></label>'+
  '<button data-family-close>Annuler</button>');
 const input=$('#sr-table-product-search');
 catalogueProductInput(input,{choose:card=>{
  input.value=card.name;
  if(familyCommit(()=>{
   const row=data.inventory.items.find(i=>i.id===stockId);
   if(!row||stockRoomCatalogueProduct(row))throw Error('Cette ligne a changé. Rouvre son menu.');
   window.BazarStockCommercialLinks.assign(row,card);
   window.BazarStockCommercialLinks.canonicalize(data,row.catalogId);
  },false)){familyClose();stockRoomRender();}
 }});
}

/* Short room actions replace the former all-rooms form. */
function stockRoomLocationList(mode=sharedMode()){const order=sharedPrefs().sharedCommandGroups?.['stock-room-navigation']?.modes?.[mode]?.order||[];return [...familyState().locations].sort((a,b)=>{const ai=order.indexOf(stockRoomLocationKey(a)),bi=order.indexOf(stockRoomLocationKey(b));return (ai<0?999:ai)-(bi<0?999:bi);});}
function stockSimpleAddLocation(){stockSimpleModal('<h2>Ajouter un lieu</h2><form id="srAddLocation"><label>Nom<input name="name" required></label><label>Emoji (facultatif)<input name="emoji"></label><button>Ajouter</button><button type="button" data-family-close>Annuler</button></form>');$('#srAddLocation').onsubmit=e=>{e.preventDefault();const values=new FormData(e.target),name=String(values.get('name')).trim();if(name&&familyCommit(()=>familyState().locations.push({id:stockRoomModel.uid('location'),name,emoji:String(values.get('emoji')).trim()}),false)){familyClose();reserves();}};};
function stockSimpleEditLocation(id){const l=familyState().locations.find(l=>l.id===id),shown=stockRoomLocationPresentation(l);stockSimpleModal('<h2>Modifier '+esc(shown.name)+'</h2><form id="srEditLocation"><label>Nom<input name="name" required value="'+esc(shown.name)+'"></label><label>Emoji (facultatif)<input name="emoji" value="'+esc(shown.emoji)+'"></label><button>Enregistrer</button><button type="button" id="srDeleteLocation">Supprimer ce lieu</button><button type="button" data-family-close>Fermer</button></form>');$('#srEditLocation').onsubmit=e=>{e.preventDefault();const values=new FormData(e.target);if(familyCommit(()=>{l.visualKey=stockRoomLocationKey(l);l.name=String(values.get('name')).trim();l.emoji=String(values.get('emoji')).trim();stockRoomUpdateLocationLabel(l);},false)){familyClose();reserves();}};$('#srDeleteLocation').onclick=()=>stockSimpleDeleteLocation(id);}
function stockSimpleDeleteLocation(id){const locations=familyState().locations,l=locations.find(l=>l.id===id),contains=stockRoomState().tables.some(t=>!t.deletedAt&&t.locationId===id)||data.inventory.items.some(i=>i.locationId===id);if(locations.length===1)return toast('Conservez au moins un lieu.');stockSimpleModal('<h2>Supprimer '+esc(stockRoomLocationPresentation(l).name)+' ?</h2><form id="srDeleteLocationForm">'+(contains?'<label>Conserver ses tableaux et produits dans<select name="target" required><option value="">Choisir…</option>'+locations.filter(l=>l.id!==id).map(l=>'<option value="'+esc(l.id)+'">'+esc(stockRoomLocationPresentation(l).name)+'</option>').join('')+'</select></label>':'<p>Ce lieu est vide.</p>')+'<button>Confirmer la suppression</button><button type="button" data-family-close>Annuler</button></form>');$('#srDeleteLocationForm').onsubmit=e=>{e.preventDefault();const target=new FormData(e.target).get('target');if(contains&&!target)return;if(familyCommit(()=>{for(const t of stockRoomState().tables)if(t.locationId===id)t.locationId=target;for(const i of data.inventory.items)if(i.locationId===id)i.locationId=target;familyState().locations=locations.filter(l=>l.id!==id);},false)){familyClose();reserves();}};}
stockRoomLocations=function(){stockSimpleModal('<h2>Stock</h2><div id="srGlobalPlaces" class="sr-simple-list"><button type="button" id="srGlobalAddTable">＋ Ajouter un rangement</button><button type="button" id="srGlobalOrderTables">Réorganiser les rangements</button>'+(stockRoomState().tables.some(t=>!t.deletedAt&&t.locationId===stockRoomLocation().id&&stockRoomStyle(t).hidden)?'<button type="button" id="srGlobalHiddenTables">Rangements masqués</button>':'')+'<button type="button" id="srGlobalCatalogue">Catalogue commun</button><button type="button" id="srGlobalRestore">Réintégrer un produit retiré</button><button type="button" id="srGlobalAddPlace">＋ Ajouter un lieu</button>'+stockRoomLocationList().map(l=>{const p=stockRoomLocationPresentation(l);return '<button type="button" data-sr-global-edit="'+esc(l.id)+'">'+esc(p.emoji)+(p.emoji?' ':'')+esc(p.name)+' · Modifier</button>';}).join('')+'</div><button data-family-close>Fermer</button>');$('#srGlobalAddTable').onclick=stockRoomAddTable;$('#srGlobalOrderTables').onclick=stockRoomReorderTables;$('#srGlobalHiddenTables')?.addEventListener('click',stockRoomShowHiddenTables);$('#srGlobalCatalogue').onclick=()=>familyCatalogDialog();$('#srGlobalRestore').onclick=stockRoomRestoreItems;$('#srGlobalAddPlace').onclick=stockSimpleAddLocation;$('#dialog').querySelectorAll('[data-sr-global-edit]').forEach(b=>b.onclick=()=>stockSimpleEditLocation(b.dataset.srGlobalEdit));};
const stockSimpleSharedHitBefore=sharedHit;
sharedHit=function(el){if(page==='Réserves'&&!el.closest('.shared-item-resize')){if(el.closest('[data-sr-col]'))return null;if(el.closest('.sr-place-tab')){const entry=sharedVisualGroups.find(g=>g.id==='stock-room-navigation'),group=entry&&sharedNodes(entry);if(!visualEditSession||!group||sharedConfig(group).layout!=='free')return null;}}return stockSimpleSharedHitBefore(el);};
let stockSimplePlaceDrag=null,stockSimplePlaceSkip=0;
window.addEventListener('pointerdown',e=>{const button=e.target.closest('.sr-place-tab [data-sr-location]');if(phoneAppearanceLocked||!button||page!=='Réserves'||e.button!==0)return;e.stopImmediatePropagation();const tab=button.closest('.sr-place-tab');const entry=sharedVisualGroups.find(g=>g.id==='stock-room-navigation'),group=entry&&sharedNodes(entry),cfg=group&&sharedConfig(group),key=stockRoomLocationKey(familyState().locations.find(l=>l.id===button.dataset.srLocation)),origin=group&&sharedRects(group)[key];stockSimplePlaceDrag={id:button.dataset.srLocation,tab,pointerId:e.pointerId,x:e.clientX,y:e.clientY,moved:false,free:cfg?.layout==='free',key,origin,capture:button};if(stockSimplePlaceDrag.free)try{button.setPointerCapture(e.pointerId);}catch{};},true);
window.addEventListener('pointermove',e=>{const d=stockSimplePlaceDrag;if(!d||d.pointerId!==e.pointerId)return;if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6&&!d.moved)return;e.preventDefault();e.stopImmediatePropagation();d.moved=true;if(d.free&&d.origin){d.drop={x:Math.round(Math.max(-2000,Math.min(10000,d.origin.x+e.clientX-d.x))),y:Math.round(Math.max(-2000,Math.min(10000,d.origin.y+e.clientY-d.y)))};d.tab.style.setProperty('left',d.drop.x+'px','important');d.tab.style.setProperty('top',d.drop.y+'px','important');return;}const tabs=[...document.querySelectorAll('.sr-place-tab')].sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top||a.getBoundingClientRect().left-b.getBoundingClientRect().left),other=tabs.filter(t=>t!==d.tab).find(t=>e.clientX<t.getBoundingClientRect().left+t.offsetWidth/2);d.before=other?.dataset.srPlace||null;if(!d.marker){d.marker=document.createElement('div');d.marker.className='sr-place-drop';document.body.append(d.marker);}const r=(other||tabs.at(-1)).getBoundingClientRect();Object.assign(d.marker.style,{left:(other?r.left:r.right)+'px',top:r.top+'px',height:r.height+'px'});},true);
window.addEventListener('pointerup',e=>{const d=stockSimplePlaceDrag;if(!d||d.pointerId!==e.pointerId)return;stockSimplePlaceDrag=null;d.marker?.remove();if(!d.moved)return;e.preventDefault();e.stopImmediatePropagation();stockSimplePlaceSkip=Date.now()+300;if(d.free&&d.drop){try{d.capture.releasePointerCapture(e.pointerId);}catch{}const change=()=>{const root=sharedPrefs(),pack=root.sharedCommandGroups??={},group=pack['stock-room-navigation']??={version:1,modes:{desktop:{},mobile:{}}},cfg=group.modes[sharedMode()]??={};cfg.items??={};cfg.items[d.key]={...cfg.items[d.key],width:d.origin.width,height:d.origin.height,...d.drop};};if(visualEditSession){change();applyVisualPreferences();renderVisualEditor();}else if(familyCommit(change,false))reserves();else applyVisualPreferences();return;}const ids=[...document.querySelectorAll('.sr-place-tab')].sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top||a.getBoundingClientRect().left-b.getBoundingClientRect().left).map(el=>el.dataset.srPlace).filter(id=>id!==d.id),index=d.before?ids.indexOf(d.before):ids.length;ids.splice(index<0?ids.length:index,0,d.id);const widths=Object.fromEntries([...document.querySelectorAll('.sr-place-tab')].map(el=>[el.dataset.srPlace,el.getBoundingClientRect().width])),change=()=>{const root=sharedPrefs(),pack=root.sharedCommandGroups??={},group=pack['stock-room-navigation']??={version:1,modes:{desktop:{},mobile:{}}},cfg=group.modes[sharedMode()]??={};cfg.order=ids.map(id=>stockRoomLocationKey(familyState().locations.find(l=>l.id===id)));if(cfg.layout==='free'){let x=0;cfg.items??={};for(const id of ids){const key=stockRoomLocationKey(familyState().locations.find(l=>l.id===id));cfg.items[key]={...cfg.items[key],x,y:0,width:widths[id],height:34};x+=widths[id]+7;}cfg.items.srLocations={...cfg.items.srLocations,x,y:0,width:36,height:34};}};if(visualEditSession){change();reserves();renderVisualEditor();}else if(familyCommit(()=>{change();familyState().locations.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id));},false))reserves();},true);
window.addEventListener('pointercancel',()=>{const d=stockSimplePlaceDrag;d?.marker?.remove();stockSimplePlaceDrag=null;if(d?.free)applyVisualPreferences();},true);
window.addEventListener('click',e=>{const tab=e.target.closest('.sr-place-tab');if(!tab||page!=='Réserves')return;if(Date.now()<stockSimplePlaceSkip){e.preventDefault();e.stopImmediatePropagation();return;}if(visualEditSession&&!e.target.closest('[data-sr-place-menu]')){e.preventDefault();e.stopImmediatePropagation();selectVisualTarget('shared-item:stock-room-navigation|'+tab.id);}},true);
if(page==='Réserves')reserves();

/* Keep the existing Stock form actions visible at the top of each dialog. */
const stockActionsModalBefore=familyModal;
familyModal=function(html){stockActionsModalBefore(html);if(page!=='Réserves')return;for(const form of document.querySelectorAll('#dialog form')){const buttons=[...form.querySelectorAll(':scope > button')];if(!buttons.length)continue;const bar=document.createElement('div');bar.className='sr-form-actions';bar.setAttribute('role','group');bar.setAttribute('aria-label','Validation du formulaire');buttons.forEach(b=>bar.append(b));form.prepend(bar);}};
const stockActionsEditorBefore=renderVisualEditor;
renderVisualEditor=function(){stockActionsEditorBefore();if(page!=='Réserves')return;const panel=document.querySelector('#visualEditorPanel'),actions=panel?.querySelector('.visual-editor-actions'),title=panel?.querySelector('h2');if(actions&&title){(panel.querySelector('.visual-window-head')||title).after(actions);actions.classList.add('sr-editor-actions');}};

/* Move only Stock product forms, without rebuilding their fields or saving data. */
let stockProductDialogPosition=null;
const stockMovableProductBefore=familyStockItemDialog;
familyStockItemDialog=function(id,catalogId){stockMovableProductBefore(id,catalogId);if(page!=='Réserves')return;const dialog=document.querySelector('#dialog'),form=dialog.querySelector('#familyStockForm');if(!form)return;const actions=form.querySelector('.sr-form-actions');if(actions)form.prepend(actions);stockMoveProductDialog(dialog);};
const stockMovableInventoryBefore=stockSimpleAddInventory;
stockSimpleAddInventory=function(product){stockMovableInventoryBefore(product);if(page==='Réserves')stockMoveProductDialog(document.querySelector('#dialog'));};
function stockMoveProductDialog(dialog){if(phoneAppearanceLocked)return;const title=dialog.querySelector('h2');if(!title)return;dialog.classList.add('sr-movable-product');const original={left:dialog.style.left,top:dialog.style.top,right:dialog.style.right,bottom:dialog.style.bottom,margin:dialog.style.margin,position:dialog.style.position};let drag=null;const place=(x,y)=>{const r=dialog.getBoundingClientRect(),left=Math.max(4,Math.min(innerWidth-r.width-4,x)),top=Math.max(4,Math.min(innerHeight-r.height-4,y));Object.assign(dialog.style,{position:'fixed',left:left+'px',top:top+'px',right:'auto',bottom:'auto',margin:'0'});dialog.style.setProperty('--sr-dialog-top',top+'px');stockProductDialogPosition={x:left,y:top};};if(stockProductDialogPosition)place(stockProductDialogPosition.x,stockProductDialogPosition.y);title.classList.add('sr-product-drag-title');title.tabIndex=0;title.title='Déplacer cette fenêtre à la souris, ou avec les flèches';title.setAttribute('aria-label',title.textContent+' — déplacer la fenêtre');title.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const r=dialog.getBoundingClientRect();drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top};title.setPointerCapture(e.pointerId);};title.onpointermove=e=>{if(drag?.pointer!==e.pointerId)return;e.preventDefault();e.stopPropagation();place(drag.left+e.clientX-drag.x,drag.top+e.clientY-drag.y);};title.onpointerup=title.onpointercancel=e=>{drag=null;if(title.hasPointerCapture(e.pointerId))title.releasePointerCapture(e.pointerId);};title.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();e.stopPropagation();const r=dialog.getBoundingClientRect(),n=e.shiftKey?20:5;place(r.left+(e.key==='ArrowLeft'?-n:e.key==='ArrowRight'?n:0),r.top+(e.key==='ArrowUp'?-n:e.key==='ArrowDown'?n:0));};dialog.addEventListener('close',()=>{dialog.classList.remove('sr-movable-product');dialog.style.removeProperty('--sr-dialog-top');Object.assign(dialog.style,original);},{once:true});}

/* Annuler rejoint les lieux ; un réglage enregistré reste prioritaire. */
const stockUndoNavigationConfigBefore=sharedConfig;
sharedConfig=function(group){const cfg=stockUndoNavigationConfigBefore(group);if(group.entry.id==='stock-room-navigation'&&cfg.layout==='free'&&group.items.some(i=>i.id==='srUndo')&&!cfg.items.srUndo){const undo=group.items.find(i=>i.id==='srUndo'),right=Math.max(0,...group.items.filter(i=>i.id!=='srUndo').map(i=>{const p=cfg.items[i.id]||{};return (Number.isFinite(p.x)?p.x:i.el.offsetLeft)+(p.width||i.el.offsetWidth);}));cfg.items.srUndo={x:right+8,y:0,width:Math.max(68,undo.el.offsetWidth),height:34};}return cfg;};
