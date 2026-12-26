/* Stock rooms adapt the existing inventory, catalogue and visual edit session. */
const stockRoomModel=window.BazarStockRooms;
let stockRoomSearch='',stockRoomAdding=null,stockRoomLastUndo=null;
const stockRoomExpanded=new Set();
let stockRoomFound=null,stockRoomFilter='all',stockRoomSearchMatch=null;
const stockRoomStateLabels={zero:'Conservé à 0',empty:'Épuisé',low:'À racheter'};
const stockRoomFilterLabels={all:'Tout',low:'À racheter',zero:'Conservés à 0'};
const stockRoomSelectedTables=new Map(),stockRoomOpenTables=new Map();
function stockRoomPresentation(){
 if(visualViewportMode==='mobile')return 'accordion';
 return 'focus';
}
function stockRoomTablePreference(locationId){
 return 'bazar-stock-last-table:'+(data.householdId||'local')+':'+locationId;
}
function stockRoomRememberTable(locationId,tableId){
 stockRoomSelectedTables.set(locationId,tableId);
 if(stockRoomPresentation()!=='focus')return;
 // This is a device preference. Keep the in-session choice if storage is unavailable.
 try{localStorage.setItem(stockRoomTablePreference(locationId),tableId);}catch{}
}
function stockRoomPresentationStates(tables){
 return familyShop.withProductReadCache(()=>{
  const restock=new Map();
  return new Map(tables.map(table=>[table.id,stockRoomModel.tableItems(data,table.id).map(row=>{
   const product=stockRoomCatalogueProduct(row),count=BazarPurchaseStock.countDetails(row,product);
   const rule=stockRoomRestockCard(row,product),automatic=rule?.restock?.mode==='automatic';
   let state=count.quantity===0?(row.keepAtZero&&!automatic?'zero':'empty'):'';
   if((count.confirmed||count.quantity===0)&&automatic){
    if(!restock.has(rule.id))restock.set(rule.id,BazarAutomaticRestock.inspect(data,rule));
    const result=restock.get(rule.id);
    if(result.quantity!==null&&result.quantity<=rule.restock.threshold)state='low';
   }
   return {row,state};
  })]));
 });
}
function stockRoomFilterCounts(rows){
 const counts={low:0,zero:0};
 for(const {state} of rows)if(Object.hasOwn(counts,state))counts[state]++;
 return counts;
}
function stockRoomTag(state,label){
 return state?'<span class="sr-tag sr-tag-'+state+'">'+esc(label)+'</span>':'';
}
function stockRoomRailMeta(rows){
 const counts=stockRoomFilterCounts(rows);
 return rows.length+(counts.low?stockRoomTag('low',counts.low):'');
}
function stockRoomFilters(rows){
 const counts=stockRoomFilterCounts(rows);
 return '<div class="sr-filters" role="group" aria-label="Filtrer les produits">'+
  Object.entries(stockRoomFilterLabels).map(([state,label])=>'<button type="button" data-sr-filter="'+state+
   '" aria-pressed="'+(stockRoomFilter===state)+'">'+label+(state==='all'?'':' <b>'+counts[state]+'</b>')+'</button>').join('')+'</div>';
}
function stockRoomRefreshFilters(){
 const board=document.querySelector('.sr-page[data-sr-presentation=focus]');
 if(!board)return;
 const tables=stockRoomState().tables.filter(t=>!t.deletedAt&&t.locationId===stockRoomLocation().id&&!stockRoomStyle(t).hidden);
 const states=stockRoomPresentationStates(tables);
 for(const button of board.querySelectorAll('[data-sr-focus]'))button.querySelector('.sr-rail-meta').innerHTML=stockRoomRailMeta(states.get(button.dataset.srFocus)||[]);
 const current=board.querySelector('.sr-current [data-sr-table]');
 if(!current)return;
 const currentRows=states.get(current.dataset.srTable)||[],counts=stockRoomFilterCounts(currentRows);
 for(const node of current.querySelectorAll('[data-sr-filter] b'))node.textContent=counts[node.parentElement.dataset.srFilter];
 const rows=new Map(currentRows.map(({row,state})=>[row.id,state]));
 for(const tr of current.querySelectorAll('[data-sr-row]')){
  const state=rows.get(tr.dataset.srRow)||'';
  if(tr.dataset.srState===state)continue;
  tr.dataset.srState=state;
  tr.querySelector('.sr-row-tag').innerHTML=stockRoomTag(state,stockRoomStateLabels[state]);
 }
}
function stockRoomOrderedTables(tables,mode=visualViewportMode){
 const ranks=stockRoomPrefs().modes[mode]||{};
 return tables.map(table=>({table,style:stockRoomStyle(table,mode)})).sort((a,b)=>{
  const prior=a.style.column-b.style.column||a.style.order-b.style.order;
  const rankA=ranks[a.table.id]?.railOrder??Infinity,rankB=ranks[b.table.id]?.railOrder??Infinity;
  return rankA===rankB?prior:rankA-rankB;
 });
}
function stockRoomSections(location,tables,navigation){
 const focused=stockRoomPresentation()==='focus';
 const shown=stockRoomOrderedTables(tables);
 const visible=shown.filter(entry=>!entry.style.hidden);
 if(!visible.length){
  const empty='<p>Aucun tableau visible dans ce lieu.</p>';
  return focused?'<div class="sr-focus"><aside class="sr-sidebar">'+navigation+stockRoomRail('')+'</aside>'+stockRoomCurrent(empty)+'</div>':empty;
 }
 let selectedId=stockRoomSelectedTables.get(location.id);
 if(!selectedId&&stockRoomPresentation()==='focus'){
  try{selectedId=localStorage.getItem(stockRoomTablePreference(location.id));}catch{}
 }
 const selected=visible.find(({table})=>table.id===selectedId)||visible[0];
 if(stockRoomPresentation()==='accordion'){
  const opened=stockRoomOpenTables.get(location.id)||new Set([selected.table.id]);
  stockRoomOpenTables.set(location.id,opened);
  return '<div class="sr-accordion">'+visible.map(({table})=>stockRoomTable(table,opened.has(table.id))).join('')+'</div>';
 }
 const states=stockRoomPresentationStates(visible.map(({table})=>table));
 const rail=stockRoomRail(visible.length>1?visible.map(({table,style})=>
  '<button type="button" class="sr-rail-item" data-sr-focus="'+esc(table.id)+'" aria-pressed="'+(table.id===selected.table.id)+'">'+
  '<span class="sr-rail-name">'+esc(style.title||table.name)+'</span>'+
  '<span class="sr-rail-meta">'+stockRoomRailMeta(states.get(table.id))+'</span></button>').join(''):'');
 return '<div class="sr-focus"><aside class="sr-sidebar">'+navigation+rail+'</aside>'+
  stockRoomCurrent(stockRoomTable(selected.table,undefined,{rows:states.get(selected.table.id),location:stockRoomLocationPresentation(location).name}))+'</div>';
}
function stockRoomRail(content){
 return '<div id="stockRoomRail" class="sr-rail" role="navigation" aria-label="Rangements">'+content+'</div>';
}
function stockRoomCurrent(content){
 return '<div id="stockRoomCurrent" class="sr-current" aria-label="Tableau des produits">'+content+'</div>';
}
function stockRoomBindPresentation(root){
 for(const input of root.querySelectorAll('[data-sr-auto],[data-sr-threshold]'))input.onchange=()=>stockRoomEditRestock(input);
 const board=root.querySelector('.sr-page[data-sr-presentation=focus]');
 if(board){
  board.dataset.srFilter=stockRoomFilter;
  board.querySelectorAll('[data-sr-filter]').forEach(button=>button.onclick=()=>{
   board.querySelector('[data-sr-filter][aria-pressed=true]').setAttribute('aria-pressed','false');
   stockRoomFilter=board.dataset.srFilter=button.dataset.srFilter;
   button.setAttribute('aria-pressed','true');
  });
 }
 root.querySelectorAll('[data-sr-focus]').forEach(button=>button.onclick=()=>{
  const id=button.dataset.srFocus;
  stockRoomSearchMatch=null;
  stockRoomRememberTable(stockRoomLocation().id,id);
  stockRoomRender();
  root.querySelector('[data-sr-focus="'+CSS.escape(id)+'"]')?.focus();
 });
 root.querySelectorAll('[data-sr-toggle]').forEach(button=>button.onclick=()=>{
  const id=button.dataset.srToggle,opened=stockRoomOpenTables.get(stockRoomLocation().id);
  if(opened.has(id))opened.delete(id);else opened.add(id);
  button.setAttribute('aria-expanded',String(opened.has(id)));
  document.getElementById('sr-body-'+id).hidden=!opened.has(id);
 });
 const find=$('#srSearch');
 root.querySelector('#srClearMatch')?.addEventListener('click',()=>{stockRoomSearchMatch=null;stockRoomRender();$('#srSearch').focus();});
 find.onkeydown=event=>{
  const first=$('#srSearchResults [data-sr-found]');
  if(event.key==='Escape'&&find.value){event.preventDefault();event.stopPropagation();find.value=stockRoomSearch='';stockRoomSearchResults();}
  if(first&&event.key==='ArrowDown'){event.preventDefault();first.focus();}
  if(first&&event.key==='Enter'){event.preventDefault();first.click();}
 };
 const id=stockRoomFound;
 stockRoomFound=null;
 if(id){
  const row=root.querySelector('[data-sr-row="'+CSS.escape(id)+'"]');
  row?.classList.add('sr-found');
  row?.querySelector('[data-sr-stock]')?.focus({preventScroll:true});
  row?.scrollIntoView({block:'nearest'});
 }
}
function stockRoomCountControl(input){
 if(input.validity.badInput||input.value!==''&&(!Number.isFinite(input.valueAsNumber)||input.valueAsNumber<0))return false;
 const row=data.inventory.items.find(i=>i.id===input.dataset.srStock);
 if(!row)return false;
 const quantity=input.value===''?null:input.valueAsNumber;
 const previous=row.quantity;
 if(quantity===previous)return true;
 const product=stockRoomCatalogueProduct(row),rule=stockRoomRestockCard(row,product);
 const automatic=rule?.restock?.mode==='automatic';
 const change=()=>BazarAutomaticRestock.withStockEdit(automatic?rule.id:null,
  ()=>familyCommit(()=>stockRoomSetCount(row,quantity,product),false));
 const bridge=window.BazarCloud,ok=bridge?.withStockCount?bridge.withStockCount(row.id,change):change();
 if(!ok)input.value=previous??'';
 else if(automatic||quantity===0||previous===0)stockRoomRefreshFilters();
 return ok;
}

function stockRoomRoot(){return visualEditSession?.draft||data.visualPreferences;}
function stockRoomState(){return stockRoomModel.ensure(data);}
function stockRoomPrefs(){const root=stockRoomRoot();root.stockRoomTables??={view:{},modes:{desktop:{},mobile:{}}};return root.stockRoomTables;}
function stockRoomStyle(t,mode=sharedMode()){const p=stockRoomPrefs(),root=stockRoomRoot(),prior={...root.familyShoppingVisual?.modes?.desktop?.[t.locationId],...root.familyShoppingVisual?.modes?.[mode]?.[t.locationId]};delete prior.title;delete prior.emoji;return {...familyPlaceBase(),...prior,borderWidth:1,radius:17,cartSize:30,formatWidth:64,productWidth:0,headerWeight:600,headerSize:0,buyWidth:132,rowSpace:4,column:t.column,order:t.order,hidden:false,...p.modes?.desktop?.[t.id],...p.modes?.[mode]?.[t.id],cartSize:p.cartSizes?.[mode]||p.cartSizes?.desktop||30,emoji:p.modes?.[mode]?.[t.id]?.emoji??p.modes?.desktop?.[t.id]?.emoji??t.emoji};}
function stockRoomLocationKey(l){return l.visualKey||((l.emoji?l.emoji+' ':'')+l.name).trim();}
function stockRoomLocationPresentation(l){const key=stockRoomLocationKey(l),root=visualEditSession?.draft||data.visualPreferences,cfg=root.sharedCommandGroups?.['stock-room-navigation']?.modes?.[sharedMode()]?.items?.[key],label=String(cfg?.label||'').trim();if(!label)return {name:l.name,emoji:l.emoji||''};const emoji=l.emoji||'';return {name:emoji&&label.startsWith(emoji)?label.slice(emoji.length).trim():label,emoji:emoji&&label.startsWith(emoji)?emoji:''};}
function stockRoomUpdateLocationLabel(l){const key=stockRoomLocationKey(l);l.visualKey=key;for(const root of [data.visualPreferences,visualEditSession?.draft,visualEditSession?.baseline].filter(Boolean))for(const mode of ['desktop','mobile']){const cfg=root.sharedCommandGroups?.['stock-room-navigation']?.modes?.[mode]?.items?.[key];if(cfg)cfg.label=((l.emoji?l.emoji+' ':'')+l.name).trim();}}
function stockRoomLocation(){const id=stockRoomPrefs().view?.locationId;return familyState().locations.find(l=>l.id===id)||familyState().locations[0];}
function stockRoomView(fn){if(visualEditSession){fn(stockRoomPrefs().view??={});applyVisualPreferences();return true;}const before=structuredClone(data.visualPreferences);fn(stockRoomPrefs().view??={});try{const persist=window.BazarCloud?.saveStockLocation;const ok=persist?persist(stockRoomPrefs().view.locationId):save();if(ok===false)throw Error('Enregistrement impossible');return true;}catch(e){data.visualPreferences=before;toast(e.message);return false;}}
function stockRoomPurchaseProduct(row){
 return stockRoomCatalogueProduct(row)||{id:'stock:'+row.id,stockRowId:row.id,name:row.name,purchaseUnit:row.unit||'article'};
}
function stockRoomCatalogueProduct(i){return familyShop.officialStock(data,i);}
function stockRoomCart(i,focused=false){
 const product=stockRoomPurchaseProduct(i),id=product.id,request=stockRoomRequests()[id],expanded=stockRoomExpanded.has(id)||request;
 const name=esc(product.name);
 return '<span class="sr-cart" data-sr-buy="'+esc(id)+'" data-sr-buy-stock="'+esc(i.id)+'">'+
  '<button type="button" data-sr-cart title="Quantité à acheter" aria-label="Acheter '+name+'" aria-expanded="'+!!expanded+'">'+
  (focused?stockRoomBasketIcon:'🛒')+'</button>'+
  '<span '+(!expanded?'hidden':'')+'>'+
  '<button type="button" data-sr-minus aria-label="Diminuer l’achat">'+(focused?'▾':'−')+'</button>'+
  '<input type="number" min="0" step="any" inputmode="decimal" value="'+esc(request?.quantity??0)+'" aria-label="Quantité à acheter : '+name+'">'+
  '<button type="button" data-sr-plus aria-label="Augmenter l’achat">'+(focused?'▴':'+')+'</button></span></span>';
}
function stockRoomUnitOptions(unit=''){const values=[['pièce','Pièce'],['paquet','Paquet'],['sachet','Sachet'],['boîte','Boîte'],['pot','Pot'],
 ['barquette','Barquette'],['bouteille','Bouteille'],['pack','Pack'],['g','g'],['kg','kg'],['ml','ml'],['litre','Litre']],current=String(unit||'');if(current&&!values.some(([v])=>v===current))values.push([current,current]);return '<option value="">Choisir…</option>'+values.map(([value,label])=>'<option value="'+esc(value)+'" '+(current===value?'selected':'')+'>'+esc(label)+'</option>').join('');}
function stockRoomSetCount(row,quantity,product,confirmUnit=false){
 const count=window.BazarPurchaseStock.countDetails(row,product);
 if(!confirmUnit&&count.quantity>0&&count.officialUnit&&(!count.usesCatalogue||count.incompatible)){
  row.quantity=quantity;
  return;
 }
 window.BazarCatalogueFamille.setStockCount(row,quantity,product);
 if(quantity!==null&&count.officialUnit)delete row.stockCountReview;
}
const stockRoomBasketIcon='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h3l3 11h10l2-8H7"/><circle cx="10" cy="19" r="1"/><circle cx="18" cy="19" r="1"/></svg>';
function stockRoomRestockCard(row,product=stockRoomCatalogueProduct(row)){
 return product||data.shoppingCatalog.find(card=>card.id===row.catalogId&&card.active!==false&&card.restock);
}
function stockRoomRestockUnit(count,product,rule){
 return BazarAutomaticRestock.packageUnit(rule.restock?.unit||count.officialUnit||count.unit,product);
}
function stockRoomRestockCells(row,product,count){
 const rule=stockRoomRestockCard(row,product);
 if(!rule){
  const help='Associe une fiche du Catalogue pour régler le renouvellement.';
  return '<td class="sr-restock-toggle" title="'+esc(help)+'">—</td><td class="sr-restock-min">—</td>';
 }
 const config=rule.restock,unit=stockRoomRestockUnit(count,product,rule),name=esc(rule.name);
 return '<td class="sr-restock-toggle"><input type="checkbox" data-sr-auto="'+esc(row.id)+'" aria-label="Renouvellement automatique : '+name+'"'+
  (config?.mode==='automatic'?' checked':'')+'></td><td class="sr-restock-min"><span class="sr-restock-threshold">'+
  '<input type="number" min="0" step="any" inputmode="decimal" data-sr-threshold="'+esc(row.id)+'" value="'+esc(config?.threshold??'')+
  '" aria-label="Seuil minimum : '+name+(unit?' · '+esc(unit):'')+'" title="Renouveler à ce seuil ou en dessous'+(unit?' · '+esc(unit):'')+'"></span></td>';
}
function stockRoomEditRestock(input){
 const row=data.inventory.items.find(i=>i.id===(input.dataset.srAuto||input.dataset.srThreshold));
 if(!row)return;
 const product=stockRoomCatalogueProduct(row),rule=stockRoomRestockCard(row,product);
 if(!rule)return;
 const config=rule.restock||{},active=config.mode==='automatic',thresholdEdit=input.hasAttribute('data-sr-threshold');
 const reset=()=>{if(thresholdEdit)input.value=config.threshold??'';else input.checked=active;};
 if(visualEditSession){reset();return;}
 const threshold=thresholdEdit?input.valueAsNumber:config.threshold;
 const enabled=thresholdEdit?active:input.checked;
 if(thresholdEdit&&(!Number.isFinite(threshold)||threshold<0)){
  reset();
  toast('Renseigne un seuil supérieur ou égal à zéro.');
  return;
 }
 const count=BazarPurchaseStock.countDetails(row,product),unit=stockRoomRestockUnit(count,product,rule);
 if(!thresholdEdit&&enabled&&(!Number.isFinite(threshold)||threshold<0||!(config.quantity>0)||!unit||!BazarAutomaticRestock.destination(data,rule).store)){
  reset();
  window.BazarCataloguePage.edit(rule.id);
  const form=$('#catalogue-product-form');
  if(!form)return;
  form.querySelector('.restock-config').closest('details').open=true;
  form.elements.restockMode.value='automatic';
  form.elements.restockMode.dispatchEvent(new Event('change'));
  form.elements[!form.elements.store.value?'store':!Number.isFinite(threshold)?'restockThreshold':!(config.quantity>0)?'restockQuantity':'purchaseUnit']?.focus();
  return;
 }
 if(thresholdEdit?threshold===config.threshold:enabled===active)return;
 if(!familyCommit(()=>{
  rule.restock={...config,mode:enabled?'automatic':'manual',threshold,unit:config.unit||unit};
 },false)){reset();return;}
 for(const tr of document.querySelectorAll('[data-sr-restock-product="'+CSS.escape(rule.id)+'"]')){
  tr.querySelector('[data-sr-auto]').checked=enabled;
  tr.querySelector('[data-sr-threshold]').value=threshold??'';
 }
 stockRoomRefreshFilters();
}
function stockRoomRow(i,state){
 const model=window.BazarCatalogueFamille,product=stockRoomCatalogueProduct(i),name=product?.name||i.name;
 const count=BazarPurchaseStock.countDetails(i,product),unit=count.officialUnit,format=unit&&model.commercialFields(product).purchaseFormat;
 const review=count.quantity>0&&unit&&(count.incompatible||!count.usesCatalogue)?'Comptage : '+(count.unit||'à confirmer'):'';
 const description=[unit,format,review].filter(Boolean).join(' · ');
 const quantity='<div class="sr-count"><button type="button" data-sr-count-step="-1" aria-label="Diminuer le stock : '+esc(name)+'">−</button><input data-sr-stock="'+esc(i.id)+'" type="number" min="0" step="any" value="'+esc(i.quantity??'')+'" placeholder="À compter" aria-label="Stock réel : '+esc(name)+'"><button type="button" data-sr-count-step="1" aria-label="Augmenter le stock : '+esc(name)+'">+</button></div>';
 const unknownUnit='<select data-sr-unit="'+esc(i.id)+'" aria-label="Format du stock : '+esc(i.name)+'">'+stockRoomUnitOptions(i.unit)+'</select>';
 const menu='<button data-sr-row-menu="'+esc(i.id)+'" aria-label="Informations et modification : '+esc(name)+'" title="Format, commentaire et modification">⋯</button>';
 const row='<tr data-sr-row="'+esc(i.id)+'"';
 if(state!==undefined){
  const found=stockRoomSearchMatch?.id===i.id;
  const details=count.unit||unit,rule=stockRoomRestockCard(i,product);
  return row+' data-sr-state="'+state+'"'+(rule?' data-sr-restock-product="'+esc(rule.id)+'"':'')+(found?' class="sr-found"':'')+'><td class="sr-product-cell"><span class="sr-name">'+esc(name)+'</span>'+
   (details?'<span class="sr-unit">'+esc(details)+'</span>':'')+'</td><td class="sr-state-cell"><span class="sr-row-tag">'+stockRoomTag(state,stockRoomStateLabels[state])+
   '</span>'+(found?'<span class="sr-tag sr-tag-found">Trouvé</span>':'')+'</td><td class="sr-qty">'+quantity+
   '</td><td class="sr-actions"><span class="sr-action-controls">'+stockRoomCart(i,true)+menu+'</span></td>'+stockRoomRestockCells(i,product,count)+'</tr>';
 }
 const display=stockRoomDisplayUnit(count,unit,format,description,unknownUnit,review);
 return row+'><td>'+quantity+'</td><td>'+display+'</td><td class="sr-product-cell"><span>'+esc(name)+'</span>'+menu+'</td><td>'+stockRoomCart(i)+'</td></tr>';
}
function stockRoomDisplayUnit(count,unit,format,description,unknownUnit,review){
 if(stockRoomPresentation()==='accordion'&&unit&&count.unit)return '<span>'+esc(count.unit)+'</span>';
 return unit?'<select disabled title="'+esc(description)+'" aria-label="'+esc(description)+'"><option>'+esc([unit,format].filter(Boolean).join(' · '))+'</option></select>'+
  (review?'<small class="sr-count-review">'+esc(review)+'</small>':''):unknownUnit;
}
function stockRoomTable(t,opened,focus){const rows=focus?null:stockRoomModel.tableItems(data,t.id),refs=t.referencePasta?data.shoppingCatalog.filter(p=>window.BazarCatalogueFamille.selectable(p)&&stockRoomModel.isPasta(p.name)&&!data.inventory.items.some(i=>i.tableId===t.id&&i.catalogId===p.id)):[];return '<article id="sr-table-'+esc(t.id)+'" class="sr-table" data-sr-table="'+esc(t.id)+'"><header class="sr-header">'+ (opened===undefined?'<span class="sr-heading">':'<button type="button" class="sr-heading" data-sr-toggle="'+esc(t.id)+'" aria-controls="sr-body-'+esc(t.id)+'" aria-expanded="'+opened+'">')+'<span data-sr-emoji>'+esc(t.emoji)+'</span> <span data-sr-title>'+esc(t.name)+'</span>'+(opened===undefined?'</span>':'</button>')+(focus?'<small class="sr-table-meta">'+esc(focus.location)+' · '+focus.rows.length+' produit'+(focus.rows.length===1?'':'s')+'</small>':'')+'<button data-sr-add="'+esc(t.id)+'" title="Ajouter un produit à ce tableau">＋ Produit</button><button data-sr-table-menu="'+esc(t.id)+'" aria-label="Réglages de '+esc(t.name)+'">⋯</button></header>'+(focus?stockRoomFilters(focus.rows):'')+'<div class="sr-body" id="sr-body-'+esc(t.id)+'" '+(opened===false?'hidden':'')+'>'+(focus?'<table class="sr-compact" aria-label="Produits et quantités"><colgroup><col data-sr-focus-width="focusProductWidth"><col class="sr-state-col" data-sr-focus-width="focusStateWidth"><col class="sr-qty-col" data-sr-focus-width="focusStockWidth"><col class="sr-actions-col" data-sr-focus-width="focusCoursesWidth"><col class="sr-auto-col" data-sr-focus-width="focusAutoWidth"><col class="sr-threshold-col" data-sr-focus-width="focusThresholdWidth"></colgroup><thead><tr><th scope="col" data-sr-col="focusProductWidth">Produit</th><th scope="col" data-sr-col="focusStateWidth">État</th><th scope="col" data-sr-col="focusStockWidth" class="sr-stock-heading">Stock</th><th scope="col" data-sr-col="focusCoursesWidth" class="sr-courses-heading">Courses</th><th scope="col" data-sr-col="focusAutoWidth" class="sr-restock-heading" aria-label="Renouvellement automatique">Auto</th><th scope="col" data-sr-col="focusThresholdWidth" class="sr-restock-heading">Seuil</th></tr></thead><tbody>'+focus.rows.map(({row,state})=>stockRoomRow(row,state)).join('')+'</tbody></table><p class="sr-filter-empty">Aucun produit dans cette vue.</p>':'<table><colgroup><col class="sr-stock-col"><col class="sr-format-col"><col class="sr-product-col"><col class="sr-buy-col"></colgroup><thead><tr><th>Quantité</th><th>Format</th><th>Produit</th><th>🛒</th></tr></thead><tbody>'+rows.map(row=>stockRoomRow(row)).join('')+'</tbody></table>')+(opened!==undefined&&!rows.length?'<p class="sr-mobile-empty">Aucun produit dans ce rangement.</p>':'')+(refs.length?'<details class="sr-references"><summary>Catalogue · présence à confirmer ('+refs.length+')</summary>'+refs.map(p=>'<div>'+esc(p.name)+' <button data-sr-reference="'+esc(p.id)+'" data-sr-destination="'+esc(t.id)+'">Inventorier</button></div>').join('')+'</details>':'')+'</div></article>';}
function stockRoomNavigation(location,focused){
 const places=typeof stockRoomLocationList==='function'?stockRoomLocationList(focused?'desktop':undefined):familyState().locations;
 const placeButton=loc=>{
  const shown=stockRoomLocationPresentation(loc);
  return '<span class="sr-place-tab" id="'+esc(stockRoomLocationKey(loc))+'" data-sr-place="'+esc(loc.id)+'"><button class="sr-place-select" data-sr-location="'+esc(loc.id)+
   '" aria-pressed="'+(loc.id===location.id)+'" title="'+esc(shown.name)+'">'+esc(!focused&&shown.emoji?shown.emoji+' ':'')+esc(shown.name)+'</button></span>';
 };
 return '<nav id="stockRoomNav" class="sr-nav" aria-label="Lieux du Stock">'+places.map(placeButton).join('')+
  '<button type="button" id="srLocations" aria-label="Gérer les rangements" title="Gérer les rangements">⋯</button></nav>';
}
function stockRoomSearchBar(focused){
 const match=focused&&stockRoomSearchMatch;
 return '<div id="stockRoomTools" class="sr-tools">'+(focused?'<div class="sr-search-frame"><span class="sr-search-icon" aria-hidden="true"></span>':'')+
  '<input id="srSearch" type="search" placeholder="Rechercher un produit dans tout le stock…" aria-label="Recherche globale Stock" value="'+esc(stockRoomSearch)+'"'+(match?' hidden':'')+'>'+
  (match?'<span class="sr-search-match"><strong>'+esc(match.name)+'</strong><small>'+esc(match.path)+'</small></span><button type="button" id="srClearMatch" aria-label="Effacer le résultat">×</button>':'')+
  (focused?'</div>':'')+'</div>'+
  '<div id="srSearchResults" '+(!stockRoomSearch?'hidden':'')+'></div>';
}
function stockRoomRender(){
 if(!data.familyShopping?.stockRooms?.seededVersion){
  if(visualEditSession)return toast('Quitte la personnalisation pour initialiser les lieux.');
  if(!familyCommit(()=>stockRoomState(),false))return;
 }
 const state=stockRoomState(),l=stockRoomLocation(),tables=state.tables.filter(t=>!t.deletedAt&&t.locationId===l.id);
 const presentation=stockRoomPresentation(),focused=presentation==='focus',navigation=stockRoomNavigation(l,focused);
 $('#main').innerHTML='<section class="sr-page" data-sr-presentation="'+presentation+'">'+(focused?'<div id="stockFocusWorkspace">':'')+'<div id="stockRoomWelcome" class="sr-welcome" aria-label="Barre de recherche">'+
  (focused?'':navigation)+stockRoomSearchBar(focused)+'</div><datalist id="srStockUnits"><option value="kg"><option value="g"><option value="litre"><option value="ml"><option value="paquet"><option value="pièce"><option value="bouteille"><option value="barquette"></datalist>'+
  stockRoomSections(l,tables,navigation)+(focused?'</div>':'')+'</section>';
 const root=$('#main');root.querySelectorAll('[data-sr-location]').forEach(b=>b.onclick=()=>{if(stockRoomView(v=>v.locationId=b.dataset.srLocation)){stockRoomSearchMatch=null;stockRoomRender();}});$('#srLocations').onclick=stockRoomLocations;$('#srSearch').oninput=e=>{stockRoomSearch=e.target.value;stockRoomSearchResults();};root.querySelectorAll('[data-sr-add]').forEach(b=>b.onclick=()=>stockSimpleTableProduct(b.dataset.srAdd));root.querySelectorAll('[data-sr-reference]').forEach(b=>b.onclick=()=>stockSimpleAddInventory(data.shoppingCatalog.find(p=>p.id===b.dataset.srReference),b.dataset.srDestination));root.querySelectorAll('[data-sr-edit]').forEach(b=>b.onclick=()=>stockRoomEdit(b.dataset.srEdit));root.querySelectorAll('[data-sr-row-menu]').forEach(b=>b.onclick=()=>stockRoomItemMenu(b.dataset.srRowMenu));root.querySelectorAll('[data-sr-table-menu]').forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();stockRoomTableMenu(b.dataset.srTableMenu);});root.querySelectorAll('[data-sr-stock]').forEach(input=>input.onchange=()=>stockRoomCountControl(input));root.querySelectorAll('[data-sr-count-step]').forEach(button=>button.onclick=()=>{const input=button.parentElement.querySelector('[data-sr-stock]');if(!input)return;const delta=Number(button.dataset.srCountStep);if(input.value===''&&delta<0)return;input.value=Math.max(0,Math.round(((Number(input.value)||0)+delta)*1e8)/1e8);stockRoomCountControl(input);});root.querySelectorAll('[data-sr-unit]').forEach(input=>input.onchange=()=>{familyCommit(()=>{const item=data.inventory.items.find(i=>i.id===input.dataset.srUnit);if(item)item.unit=input.value.trim();},false);stockRoomRefreshFilters();});stockRoomBindCarts(root);if(typeof stockRoomBindPlaces==='function')stockRoomBindPlaces();stockRoomSearchResults();stockRoomRenderUndo();stockRoomBindPresentation(root);applyVisualPreferences();}
reserves=stockRoomRender;
function stockRoomSearchResults(){
 const out=$('#srSearchResults');
 if(!out)return;
 const q=stockRoomSearch.trim();
 out.hidden=!q;
 if(!q){out.replaceChildren();return;}
 const tables=new Map(stockRoomState().tables.filter(t=>!t.deletedAt).map(t=>[t.id,t]));
 const places=new Map(familyState().locations.map(l=>[l.id,l]));
 const results=familyShop.withProductReadCache(()=>stockRoomModel.search(data,q,{
  cardOf:stockRoomCatalogueProduct,placeOf:row=>tables.get(row.tableId)
 }));
 const focused=stockRoomPresentation()==='focus';
 out.innerHTML=results.map(({row,name,place,count})=>{
  const location=places.get(place?.locationId||row.locationId);
  const path=[location&&stockRoomLocationPresentation(location).name,place&&(stockRoomStyle(place).title||place.name)].filter(Boolean).join(' → ');
  const quantity=count.quantity===null?'À compter':[count.quantity,count.unit].filter(Boolean).join(' ');
  const at=name.toLocaleLowerCase('fr').indexOf(q.toLocaleLowerCase('fr'));
  const label=focused&&at>=0?esc(name.slice(0,at))+'<mark>'+esc(name.slice(at,at+q.length))+'</mark>'+esc(name.slice(at+q.length)):esc(name);
  return '<button type="button" data-sr-found="'+esc(row.id)+'"><span><strong>'+label+'</strong><small>'+
   esc(path||'Sans rangement')+'</small></span><b>'+esc(quantity)+'</b></button>';
 }).join('')||'<p>Aucun produit correspondant.</p>';
 if(focused&&results.length)out.insertAdjacentHTML('beforeend','<small class="sr-search-footer">'+results.length+' résultat'+(results.length===1?'':'s')+' dans toutes les pièces · Entrée ouvre le premier</small>');
 out.querySelectorAll('[data-sr-found]').forEach(button=>button.onclick=()=>{
  const row=data.inventory.items.find(item=>item.id===button.dataset.srFound),table=tables.get(row?.tableId);
  if(!row)return stockRoomSearchResults();
  if(!table||stockRoomStyle(table).hidden)return stockRoomEdit(row.id);
  if(!stockRoomView(view=>view.locationId=table.locationId))return;
  stockRoomRememberTable(table.locationId,table.id);
  const opened=stockRoomOpenTables.get(table.locationId)||new Set();
  opened.add(table.id);stockRoomOpenTables.set(table.locationId,opened);
  if(focused)stockRoomSearchMatch={id:row.id,name:button.querySelector('strong').textContent,path:button.querySelector('small').textContent};
  stockRoomFound=row.id;stockRoomSearch='';stockRoomFilter='all';
  stockRoomRender();
 });
}
function stockRoomApplyForm(target,values){const table=stockRoomState().tables.find(t=>t.id===values.get('tableId')&&!t.deletedAt);if(!table)throw Error('Choisis un tableau pour ce produit.');Object.assign(target,{tableId:table.id,locationId:table.locationId,note:String(values.get('note')||'').trim()});if(values.has('format'))target.format=String(values.get('format')||'').trim();}
// Existing catalogue/À ranger entry points get the same additional fields.
const stockRoomOriginalDialog=familyStockItemDialog;
familyStockItemDialog=function(id,catalogId){stockRoomOriginalDialog(id,catalogId);const form=$('#familyStockForm');if(!form)return;const item=data.inventory.items.find(i=>i.id===id),tables=stockRoomState().tables.filter(t=>!t.deletedAt),selected=stockRoomAdding||item?.tableId||tables.find(t=>t.locationId===stockRoomLocation().id)?.id;stockRoomAdding=null;const label=document.createElement('label');label.innerHTML='Tableau<select name="tableId" required>'+tables.map(t=>'<option value="'+esc(t.id)+'" '+(t.id===selected?'selected':'')+'>'+esc(familyState().locations.find(l=>l.id===t.locationId)?.name||'')+' → '+esc(t.name)+'</option>').join('')+'</select>';form.elements.locationId.closest('label').replaceWith(label);const linked=item&&stockRoomCatalogueProduct(item),format=linked?.purchaseFormat||(!linked?item?.format:'');form.insertAdjacentHTML('afterbegin','<label>Format<input '+(form.elements.unit.readOnly?'disabled':'name="format"')+' value="'+esc(format||'')+'"></label><label>Commentaire<input name="note" value="'+esc(item?.note||'')+'"></label>');};
function stockRoomEdit(id,catalogId,tableId){stockRoomAdding=tableId||null;familyStockItemDialog(id,catalogId);};
function stockRoomItemMenu(id){const i=data.inventory.items.find(i=>i.id===id),p=stockRoomCatalogueProduct(i);familyModal('<h2>'+esc(p?.name||i.name)+'</h2><div class="sr-menu"><button id="srEditItem">Modifier / déplacer</button>' +(p?'<button id="srCatalogueItem">Fiche catalogue</button>':
  (stockRoomRestockCard(i,p)?'<button id="srCatalogueItem">Réglages du produit</button>':'')+'<button id="srLinkItem">Rattacher au catalogue</button>')+(i.quantity===0&&stockRoomRestockCard(i,p)?.restock?.mode!=='automatic'?'<button type="button" id="srKeepZero">'+(i.keepAtZero?'Indiquer comme épuisé':'Conserver à zéro')+'</button>':'')+'<button id="srDeleteItem">Supprimer du Stock</button></div><button data-family-close>Fermer</button>');$('#srKeepZero')?.addEventListener('click',()=>{if(familyCommit(()=>{if(i.keepAtZero)delete i.keepAtZero;else i.keepAtZero=true;},false)){familyClose();stockRoomRefreshFilters();}});$('#srEditItem').onclick=()=>stockRoomEdit(id);$('#srCatalogueItem')?.addEventListener('click',()=>window.BazarCataloguePage.edit(stockRoomRestockCard(i,p).id));$('#srLinkItem')?.addEventListener('click',()=>stockSimpleTableProduct(i.tableId,id));$('#srDeleteItem').onclick=()=>{const removed=structuredClone(i),removedIndex=data.inventory.items.findIndex(x=>x.id===id);if(familyCommit(()=>{stockRoomState().deletedItems.push(removed);data.inventory.items=data.inventory.items.filter(i=>i.id!==id);},false)){familyClose();stockRoomRender();stockRoomUndo('Produit retiré',()=>{if(!data.inventory.items.some(i=>i.id===id))data.inventory.items.splice(Math.min(removedIndex,data.inventory.items.length),0,removed);stockRoomState().deletedItems=stockRoomState().deletedItems.filter(i=>i.id!==id);});}};}
function stockRoomRestoreItems(){
 const rooms=stockRoomState(),tables=rooms.tables.filter(t=>!t.deletedAt);
 const rows=rooms.deletedItems.filter(i=>!data.inventory.items.some(row=>row.id===i.id));
 familyModal('<h2>Produits retirés du Stock</h2>'+rows.map(row=>{
  const product=stockRoomCatalogueProduct(row),table=tables.find(t=>t.id===row.tableId);
  const title=product?.name||row.name;
  return '<form data-sr-restore="'+esc(row.id)+'"><p>'+esc(title)+' · '+esc(row.quantity??'À compter')+'</p>'+
   '<label>Tableau<select name="table" required><option value="">Choisir…</option>'+tables.map(t=>'<option value="'+esc(t.id)+'" '+(t.id===table?.id?'selected':'')+'>'+esc((familyState().locations.find(l=>l.id===t.locationId)?.name||'')+' → '+t.name)+'</option>').join('')+
   '</select></label><button>Réintégrer</button></form>';
 }).join('')+(!rows.length?'<p>Aucun produit retiré.</p>':'')+'<button data-family-close>Fermer</button>');
 $('#dialog').querySelectorAll('[data-sr-restore]').forEach(form=>form.onsubmit=e=>{
  e.preventDefault();
  if(familyCommit(()=>window.BazarStockCommercialLinks.restore(data,form.dataset.srRestore,form.elements.table.value),false)){
   stockRoomLastUndo=null;familyClose();stockRoomRender();
  }
 });
}
function stockRoomRenderUndo(){document.querySelector('.sr-undo')?.remove();if(!stockRoomLastUndo)return;const button=document.createElement('button');button.type='button';button.id='srUndo';button.className='sr-undo';button.textContent='↶ Annuler';button.setAttribute('aria-label','Annuler la dernière suppression du Stock');button.onclick=()=>{const fn=stockRoomLastUndo;if(fn&&familyCommit(fn,false)){stockRoomLastUndo=null;stockRoomRender();}};document.querySelector('#stockRoomNav')?.append(button);applyVisualPreferences();}
function stockRoomUndo(text,fn){stockRoomLastUndo=fn;stockRoomRenderUndo();}
function stockRoomSetTableOrder(ids,mode=visualViewportMode){
 const ranks=stockRoomPrefs().modes[mode];
 ids.forEach((id,index)=>(ranks[id]??={}).railOrder=index);
}
function stockRoomAppendTable(id,locationId){
 const others=stockRoomState().tables.filter(t=>!t.deletedAt&&t.locationId===locationId&&t.id!==id);
 for(const mode of ['desktop','mobile']){
  const order=stockRoomOrderedTables(others,mode).map(entry=>entry.table.id);
  stockRoomSetTableOrder([...order,id],mode);
 }
}
function stockRoomAddTable(){
 const locationId=stockRoomLocation().id;
 familyModal('<h2>Ajouter un rangement</h2><form id="srNewTable"><label>Nom<input name="name" required></label>'+
  '<label>Emoji (facultatif)<input name="emoji" value="📦"></label><button>Ajouter</button>'+
  '<button type="button" data-family-close>Annuler</button></form>');
 $('#srNewTable').onsubmit=e=>{
  e.preventDefault();
  const values=new FormData(e.target);
  let table;
  if(familyCommit(()=>{
   table=stockRoomModel.addTable(data,{name:values.get('name'),emoji:values.get('emoji'),locationId});
   stockRoomAppendTable(table.id,locationId);
  },false)){
   stockRoomSearchMatch=null;
   stockRoomRememberTable(locationId,table.id);
   if(stockRoomPresentation()==='accordion'){
    const opened=stockRoomOpenTables.get(locationId)||new Set();
    opened.add(table.id);
    stockRoomOpenTables.set(locationId,opened);
   }
   familyClose();stockRoomRender();
  }
 };
}
function stockRoomReorderTables(){
 const locationId=stockRoomLocation().id,mode=visualViewportMode;
 const tables=()=>stockRoomState().tables.filter(t=>!t.deletedAt&&t.locationId===locationId);
 const ordered=stockRoomOrderedTables(tables(),mode).map(entry=>entry.table);
 const original=ordered.map(t=>t.id);
 familyModal('<h2>Réorganiser les rangements</h2><form id="srReorderTables">'+
  '<label>Rangement<select name="table"></select></label>'+
  '<p><button type="button" data-sr-step="-1">Monter</button> <button type="button" data-sr-step="1">Descendre</button></p>'+
  '<button>Enregistrer</button><button type="button" data-family-close>Annuler</button></form>');
 const form=$('#srReorderTables'),select=form.elements.table;
 const steps=[...form.querySelectorAll('[data-sr-step]')];
 const update=()=>steps.forEach(button=>button.disabled=!ordered[select.selectedIndex+Number(button.dataset.srStep)]||select.selectedIndex<0);
 const draw=selected=>{
  select.innerHTML=ordered.map(t=>'<option value="'+esc(t.id)+'">'+esc(stockRoomStyle(t).title||t.name)+'</option>').join('');
  if(selected)select.value=selected;
  update();
 };
 select.onchange=update;
 for(const button of steps)button.onclick=()=>{
  const from=select.selectedIndex,to=from+Number(button.dataset.srStep);
  if(from<0||!ordered[to])return;
  [ordered[from],ordered[to]]=[ordered[to],ordered[from]];
  draw(ordered[to].id);
  if(button.disabled)select.focus();
 };
 draw();
 form.onsubmit=e=>{
  e.preventDefault();
  if(ordered.every((table,index)=>table.id===original[index]))return familyClose();
  if(familyCommit(()=>{
   const current=stockRoomOrderedTables(tables(),mode).map(({table})=>table.id);
   if(current.length!==original.length||current.some((id,index)=>id!==original[index]))throw Error('Les rangements ont changé. Rouvre leur gestion.');
   stockRoomSetTableOrder(ordered.map(t=>t.id),mode);
  },false)){familyClose();stockRoomRender();}
 };
}
function stockRoomShowHiddenTables(){
 const mode=visualViewportMode,locationId=stockRoomLocation().id;
 const hidden=stockRoomState().tables.filter(t=>!t.deletedAt&&t.locationId===locationId&&stockRoomStyle(t).hidden);
 familyModal('<h2>Rangements masqués</h2><div class="sr-menu">'+hidden.map(t=>
  '<button type="button" data-sr-show-table="'+esc(t.id)+'">Afficher '+esc(stockRoomStyle(t).title||t.name)+'</button>').join('')+
  '</div><button data-family-close>Fermer</button>');
 $('#dialog').querySelectorAll('[data-sr-show-table]').forEach(button=>button.onclick=()=>{
  if(familyCommit(()=>{(stockRoomPrefs().modes[mode][button.dataset.srShowTable]??={}).hidden=false;},false)){
   familyClose();stockRoomRender();
  }
 });
}
function stockRoomTableMenu(id){const current=stockRoomState().tables.find(t=>t.id===id),title=stockRoomStyle(current).title||current.name;familyModal('<h2>'+esc(title)+'</h2><div class="sr-menu"><button id="srPersonalize">Personnaliser / renommer</button><button id="srMoveTable">Changer de lieu</button><button id="srDeleteTable">Supprimer le tableau</button></div><button data-family-close>Fermer</button>');const personalize=$('#srPersonalize');if(phoneAppearanceLocked)personalize.remove();else personalize.onclick=()=>{familyClose();stockRoomSelect(id);};$('#srMoveTable').onclick=()=>stockRoomMoveLocation(id);$('#srDeleteTable').onclick=()=>{const t=stockRoomState().tables.find(t=>t.id===id),others=stockRoomState().tables.filter(t=>!t.deletedAt&&t.id!==id),items=stockRoomModel.tableItems(data,id);familyModal('<h2>Retirer '+esc(t.name)+' ?</h2><form id="srRemoveTable">'+(items.length?'<label>Déplacer ses '+items.length+' produits vers<select name="target" required><option value="">Choisir…</option>'+others.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+'</option>').join('')+'</select></label>':'<p>Aucun produit dans ce tableau.</p>')+'<button>Confirmer la suppression</button><button type="button" data-family-close>Annuler</button></form>');$('#srRemoveTable').onsubmit=e=>{e.preventDefault();const positions=items.map(i=>({id:i.id,locationId:i.locationId,tableId:i.tableId}));if(familyCommit(()=>stockRoomModel.removeTable(data,id,new FormData(e.target).get('target')),false)){familyClose();stockRoomRender();stockRoomUndo('Tableau retiré',()=>{delete t.deletedAt;for(const p of positions){const i=data.inventory.items.find(i=>i.id===p.id);if(i)Object.assign(i,p);}});}};};}
function stockRoomLocations(){if(typeof stockSimpleAddLocation==='function')stockSimpleAddLocation();}
/* Purchase ownership is separate from recipe quantities and physical inventory. */
function stockRoomRequests(){
 const week=datekey(coursesWeek()),requests=familyState().stockRequests?.[week]||{};
 const receipts=data.shoppingStockReceipts?.[week]||{};
 return Object.fromEntries(Object.entries(requests).filter(([,request])=>{
  const receipt=receipts[request.identity];
  return !receipt?.applied&&!receipt?.finalized;
 }));
}
function stockRoomSamePurchase(a,b){return !!a&&!!b&&a.quantity===b.quantity&&a.unit===b.unit&&a.needAtEdit===b.needAtEdit&&a.item?.key===b.item?.key&&a.item?.text===b.item?.text;}
function stockRoomBindCarts(root){
 root.querySelectorAll('[data-sr-buy]').forEach(control=>{
  const input=control.querySelector('input'),cart=control.querySelector('[data-sr-cart]');
  const row=()=>data.inventory.items.find(item=>item.id===control.dataset.srBuyStock);
  const change=quantity=>{
   const stock=row();
   if(!stock)return false;
   const product=stockRoomPurchaseProduct(stock);
   if(!BazarAutomaticRestock.withStockEdit(null,()=>stockRoomSetPurchase(product,quantity)))return false;
   root.querySelectorAll('[data-sr-buy]').forEach(other=>{
    if(other.dataset.srBuy===product.id)other.querySelector('input').value=String(quantity);
   });
   return true;
  };
  cart.onclick=()=>{
   if(visualEditSession)return;
   const stock=row();if(!stock)return;
   const product=stockRoomPurchaseProduct(stock);
   input.parentElement.hidden=false;
   stockRoomExpanded.add(product.id);cart.setAttribute('aria-expanded','true');
   change(stockRoomRequests()[product.id]?.quantity??(Number(product.restock?.enabled?product.restock.minimum:product.purchaseQuantity)||1));
  };
  control.querySelector('[data-sr-minus]').onclick=()=>change(Math.max(0,(Number(input.value)||0)-1));
  control.querySelector('[data-sr-plus]').onclick=()=>change((Number(input.value)||0)+1);
  input.onchange=()=>{if(input.value!==''&&input.validity.valid)change(Number(input.value));};
 });
}
function stockRoomMoveLocation(id){
 const table=stockRoomState().tables.find(t=>t.id===id&&!t.deletedAt);
 if(!table)return;
 familyModal('<h2>Déplacer '+esc(stockRoomStyle(table).title||table.name)+'</h2><form id="srMoveTableForm">'+
  '<label>Pièce de destination<select name="location" required>'+familyState().locations.map(l=>
   '<option value="'+esc(l.id)+'" '+(l.id===table.locationId?'selected':'')+'>'+esc(stockRoomLocationPresentation(l).name)+'</option>').join('')+
  '</select></label><button>Déplacer</button><button type="button" data-family-close>Annuler</button></form>');
 $('#srMoveTableForm').onsubmit=e=>{
  e.preventDefault();
  const locationId=new FormData(e.target).get('location');
  if(locationId===table.locationId)return familyClose();
  if(familyCommit(()=>{
   if(!familyState().locations.some(l=>l.id===locationId))throw Error('Pièce introuvable.');
   table.locationId=locationId;
   for(const i of stockRoomModel.tableItems(data,id))i.locationId=locationId;
   stockRoomAppendTable(id,locationId);
  },false)){familyClose();stockRoomRender();}
 };
};

// Search is an anchored overlay; it never changes the board's flow or dimensions.
document.addEventListener('click',e=>{if(page!=='Réserves')return;const panel=document.getElementById('srSearchResults');if(panel&&!e.target.closest('#srSearchResults,#srSearch'))panel.hidden=true;});
document.addEventListener('keydown',e=>{if(page==='Réserves'&&e.key==='Escape'){const panel=document.getElementById('srSearchResults');if(panel)panel.hidden=true;}});
document.addEventListener('focusin',e=>{if(page==='Réserves'&&e.target.id==='srSearch')stockRoomSearchResults();});
