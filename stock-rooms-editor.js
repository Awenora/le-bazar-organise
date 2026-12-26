/* Table settings share the existing draft, Save, Cancel and Restore controls. */
const srKey=id=>'stock-room-table:'+id;
const srId=key=>typeof key==='string'&&key.startsWith('stock-room-table:')?key.slice(17):null;
const stockRoomPositionLimit=100000;
const stockRoomFocusAppearance={
 title:'Titre',fontFamily:'Police',color:'Couleur des textes',titleColor:'Couleur du titre',
 background:'Fond',alpha:'Opacité (%)',radius:'Arrondi',borderWidth:'Épaisseur de la bordure'
};
const stockRoomFocusColumns={
 focusProductWidth:'Produit',focusStateWidth:'État',focusStockWidth:'Stock',
 focusCoursesWidth:'Courses',focusAutoWidth:'Auto',focusThresholdWidth:'Seuil'
};
const stockRoomFocusMinimums={
 focusProductWidth:125,focusStateWidth:104,focusStockWidth:115,
 focusCoursesWidth:149,focusAutoWidth:54,focusThresholdWidth:70
};
const srCleanBefore=cleanVisualPreferences;
cleanVisualPreferences=function(raw){const out=srCleanBefore(raw);if(raw?.stockRoomTables){const p=raw.stockRoomTables;out.stockRoomTables={view:structuredClone(p.view||{}),cartSizes:structuredClone(p.cartSizes||{}),modes:{desktop:{},mobile:{}}};for(const mode of ['desktop','mobile'])for(const [id,s]of Object.entries(p.modes?.[mode]||{})){const v={};for(const [k,n]of Object.entries(s)){if(typeof n==='boolean'&&['hidden','separators'].includes(k))v[k]=n;else if(typeof n==='number'&&Number.isFinite(n))v[k]=Math.max(k==='x'?-stockRoomPositionLimit:0,Math.min(['x','y'].includes(k)?stockRoomPositionLimit:3000,n));else if(typeof n==='string'&&['title','emoji','fontFamily','background','color','titleColor','separatorColor','stripeOdd','stripeEven'].includes(k))v[k]=n.slice(0,100);}out.stockRoomTables.modes[mode][id]=v;}}return out;};
const srSelectorBefore=visualSelector;
visualSelector=function(key){return srId(key)?'#sr-table-'+CSS.escape(srId(key)):srSelectorBefore(key);};
const srCandidatesBefore=allVisualCandidates;
allVisualCandidates=function(){const list=srCandidatesBefore();if(page==='Réserves'&&stockRoomPresentation()!=='accordion')for(const t of stockRoomState().tables.filter(t=>!t.deletedAt&&t.locationId===stockRoomLocation().id)){const el=document.getElementById('sr-table-'+t.id);if(el)list.push({key:srKey(t.id),el,label:'Stock · '+(stockRoomStyle(t).title||t.name)+(stockRoomStyle(t).hidden?' (masqué)':''),min:180,max:1800});}return list;};
const srValuesBefore=visualValues;
visualValues=function(key){return srId(key)?{}:srValuesBefore(key);};
function stockRoomSelect(id){
 if(!visualEditSession)startVisualEditor();
 if(!visualEditSession)return;
 selectVisualTarget(srKey(id));
}
function stockRoomChange(id,key,value){
 if(!visualEditSession||stockRoomPresentation()!=='focus')return;
 const cfg=stockRoomPrefs().modes.desktop[id]??={};
 if(Object.hasOwn(stockRoomFocusMinimums,key))value=Math.max(stockRoomFocusMinimums[key],Math.min(1200,value));
 cfg[key]=value;
 applyVisualPreferences();
}
const srEditorBefore=renderVisualEditor;
renderVisualEditor=function(){srEditorBefore();const id=srId(visualEditSession?.key);if(!id)return;const t=stockRoomState().tables.find(t=>t.id===id&&!t.deletedAt);if(!t)return;const p={...stockRoomStyle(t),title:stockRoomStyle(t).title||t.name},box=document.createElement('div');box.id='srStyleControls';const sections=[['Apparence du tableau',stockRoomFocusAppearance]];box.innerHTML=sections.map(([label,fields],index)=>'<details '+(!index?'open':'')+'><summary>'+label+'</summary>'+Object.entries(fields).map(([k,label])=>'<label class="visual-field">'+label+'<input data-sr-style="'+k+'" type="'+(typeof p[k]==='boolean'?'checkbox':typeof p[k]==='number'?'number':/^#/.test(p[k])?'color':'text')+'" '+(typeof p[k]==='boolean'?(p[k]?'checked':''):'value="'+esc(p[k]??'')+'"')+'></label>').join('')+'</details>').join('');$('#visualEditorPanel .visual-editor-actions').before(box);if($('#visualReset'))$('#visualReset').textContent='Rétablir l’apparence du tableau (conserver sa position)';box.querySelectorAll('[data-sr-style]').forEach(input=>input.oninput=()=>{if(input.type==='number'&&input.value==='')return;const v=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;stockRoomChange(id,input.dataset.srStyle,v);});};
const srResetBefore=resetVisualElement;
resetVisualElement=function(){
 const id=srId(visualEditSession?.key);if(!id)return srResetBefore();
 const cfg=stockRoomPrefs().modes.desktop[id]||{};
 for(const key of [...Object.keys(stockRoomFocusAppearance),...Object.keys(stockRoomFocusColumns),'headerWeight'])delete cfg[key];
 applyVisualPreferences();renderVisualEditor();
};
sharedVisualGroups.push({id:'stock-room-welcome',name:'Stock · Bandeau d’accueil',selector:'.sr-page',items:':scope > #stockRoomWelcome',essential:true},{id:'stock-room-navigation',name:'Stock · Navigation des lieux',selector:'#stockRoomNav',items:':scope > *',essential:true},{id:'stock-room-tools',name:'Stock · Commandes des lieux',selector:'#stockRoomTools',items:':scope > *',essential:true});
const stockRoomSharedConfigBefore=sharedConfig;
sharedConfig=function(group){
 const config=stockRoomSharedConfigBefore(group);
 if(group.entry.id.startsWith('stock-room-')&&group.root.closest('.sr-page[data-sr-presentation=focus]'))config.layout='auto';
 return config;
};
const srApplyBefore=applyVisualPreferences;
applyVisualPreferences=function(){
 srApplyBefore();
 const board=document.querySelector('.sr-page');
 if(page!=='Réserves'||!board)return;
 if(board.dataset.srPresentation!==stockRoomPresentation()){stockRoomRender();return;}
 const focus=board.dataset.srPresentation==='focus';
 const tables=new Map(stockRoomState().tables.filter(t=>!t.deletedAt).map(t=>[t.id,t]));
 for(const el of board.querySelectorAll('[data-sr-table]')){
  const table=tables.get(el.dataset.srTable);
  if(!table)continue;
  const p=stockRoomStyle(table);
  Object.assign(el.style,{fontFamily:p.fontFamily+',sans-serif',fontSize:p.fontSize+'px',fontWeight:p.fontWeight,
   color:p.color,borderRadius:p.radius+'px',borderWidth:p.borderWidth+'px'});
  const rgb=[1,3,5].map(i=>parseInt(p.background.slice(i,i+2),16));
  el.style.background='rgba('+rgb.join(',')+','+p.alpha/100+')';
  for(const key of ['padding','rowSpace','colGap','titleSize','cartSize'])el.style.setProperty('--sr-'+key,p[key]+'px');
  for(const key of ['titleColor','separatorColor','stripeOdd','stripeEven'])el.style.setProperty('--sr-'+key,p[key]);
  el.style.setProperty('--sr-headerWeight',p.headerWeight);
  el.style.setProperty('--sr-headerSize',p.headerSize?p.headerSize+'px':'.75em');
  el.style.setProperty('--sr-separator',p.separators?'1px':'0px');
  if(focus){
   const grid=el.querySelector('.sr-compact'),cfg=stockRoomPrefs().modes.desktop[table.id]||{};
   const cols=[...grid.querySelectorAll('col[data-sr-focus-width]')];
   let minWidth=0,custom=false;
   for(const col of cols){
    const key=col.dataset.srFocusWidth,width=cfg[key],min=stockRoomFocusMinimums[key];
    const valid=Number.isFinite(width);
    col.style.width=valid?Math.max(min,width)+'px':'';
    minWidth+=valid?Math.max(min,width):min;
    custom||=valid;
   }
   grid.style.minWidth=custom?Math.max(680,minWidth)+'px':'';
   grid.style.setProperty('--sr-focus-header-weight',cfg.headerWeight||600);
  }
  for(const [selector,value] of [['[data-sr-title]',p.title||table.name],['[data-sr-emoji]',p.emoji??table.emoji]]){
   const node=el.querySelector(selector);
   if(node.textContent!==value)node.textContent=value;
  }
 }
};
window.addEventListener('resize',()=>{
 if(page!=='Réserves')return;
 const view=document.querySelector('.sr-page')?.dataset.srPresentation;
 if(view&&view!==stockRoomPresentation())stockRoomRender();
});
window.addEventListener('click',e=>{
 if(page!=='Réserves'||!visualEditSession||e.target.closest('#visualEditorPanel,dialog'))return;
 const column=e.target.closest('[data-sr-col]'),heading=e.target.closest('.sr-heading');
 const table=(column||heading)?.closest('.sr-current [data-sr-table]');
 if(!table)return;
 e.preventDefault();
 e.stopImmediatePropagation();
 if(column)stockRoomSelectColumn(table.dataset.srTable,column.dataset.srCol);
 else selectVisualTarget(srKey(table.dataset.srTable));
},true);

/* Direct column controls use the existing Stock table visual draft. */
let stockColumnDrag=null;
function stockRoomSelectColumn(id,key){visualEditSession.stockColumn={id,key};selectVisualTarget(srKey(id));renderVisualEditor();document.querySelector('#sr-table-'+CSS.escape(id)+' [data-sr-col="'+key+'"]')?.focus();}
function stockRoomColumnWidth(id,key){const th=document.querySelector('#sr-table-'+CSS.escape(id)+' [data-sr-col="'+key+'"]');return Math.round(th?.getBoundingClientRect().width||stockRoomStyle(stockRoomState().tables.find(t=>t.id===id))[key]||64);}
const stockColumnsEditorBefore=renderVisualEditor;
renderVisualEditor=function(){stockColumnsEditorBefore();if(page!=='Réserves'||!visualEditSession)return;const id=srId(visualEditSession.key);if(!id)return;const t=stockRoomState().tables.find(t=>t.id===id),p=stockRoomStyle(t),box=document.querySelector('#srStyleControls');if(!box)return;const section=document.createElement('details');section.open=true;section.id='srColumnsControls';const names=stockRoomFocusColumns;
 const previous=visualEditSession.stockColumn;
 const selected=previous?.id===id&&Object.hasOwn(names,previous.key)?previous.key:Object.keys(names)[0];section.innerHTML='<summary>Colonnes · '+esc(p.title||t.name)+'</summary><p>Clique sur un en-tête du tableau. Tire son bord droit, ou utilise ← / → sur sa poignée.</p><label>Colonne<select id="srColumnChoice">'+Object.entries(names).map(([key,name])=>'<option value="'+key+'" '+(selected===key?'selected':'')+'>'+name+'</option>').join('')+'</select></label><label>Largeur (px)<input id="srColumnWidth" type="number" min="28" max="1200" step="1" value="'+stockRoomColumnWidth(id,selected)+'"></label><label><input id="srHeadersBold" type="checkbox" '+(p.headerWeight>=700?'checked':'')+'> Sous-titres en gras</label>';box.prepend(section);box.querySelectorAll(':scope > details:not(#srColumnsControls)').forEach(d=>d.open=false);section.querySelector('#srColumnChoice').onchange=e=>stockRoomSelectColumn(id,e.target.value);section.querySelector('#srColumnWidth').oninput=e=>{if(e.target.value!=='')stockRoomChange(id,selected,Math.max(28,Math.min(1200,Number(e.target.value))));};section.querySelector('#srHeadersBold').onchange=e=>stockRoomChange(id,'headerWeight',e.target.checked?700:400);};
const stockColumnsApplyBefore=applyVisualPreferences;
applyVisualPreferences=function(){stockColumnsApplyBefore();if(page!=='Réserves')return;document.querySelectorAll('[data-sr-col]').forEach(th=>{th.removeAttribute('data-sr-selected-col');if(!visualEditSession){th.querySelector('.sr-col-resize')?.remove();th.removeAttribute('tabindex');return;}th.tabIndex=0;const id=th.closest('[data-sr-table]').dataset.srTable,key=th.dataset.srCol,handle=th.querySelector('.sr-col-resize')||document.createElement('span');handle.className='sr-col-resize';handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','Largeur '+stockRoomFocusColumns[key]+' : flèches gauche et droite');handle.dataset.srColumnResize=key;th.append(handle);if(visualEditSession.stockColumn?.id===id&&visualEditSession.stockColumn.key===key)th.dataset.srSelectedCol='true';});};
window.addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-sr-column-resize]');if(!handle||page!=='Réserves'||!visualEditSession||e.button!==0)return;e.preventDefault();e.stopImmediatePropagation();const id=handle.closest('[data-sr-table]').dataset.srTable,key=handle.dataset.srColumnResize;stockColumnDrag={id,key,x:e.clientX,width:stockRoomColumnWidth(id,key),before:structuredClone(visualEditSession.draft.stockRoomTables),pointerId:e.pointerId};visualEditSession.stockColumn={id,key};visualEditSession.key=srKey(id);},true);
window.addEventListener('pointermove',e=>{const d=stockColumnDrag;if(!d||d.pointerId!==e.pointerId)return;e.preventDefault();e.stopImmediatePropagation();stockRoomChange(d.id,d.key,Math.max(28,Math.min(1200,Math.round(d.width+e.clientX-d.x))));},true);
window.addEventListener('pointerup',e=>{if(!stockColumnDrag)return;e.preventDefault();e.stopImmediatePropagation();stockColumnDrag=null;renderVisualEditor();},true);
window.addEventListener('pointercancel',()=>{if(!stockColumnDrag)return;visualEditSession.draft.stockRoomTables=stockColumnDrag.before;stockColumnDrag=null;applyVisualPreferences();},true);
window.addEventListener('keydown',e=>{const handle=e.target.closest('[data-sr-column-resize],[data-sr-col]');if(!handle||!visualEditSession||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();e.stopImmediatePropagation();const id=handle.closest('[data-sr-table]').dataset.srTable,key=handle.dataset.srColumnResize||handle.dataset.srCol;visualEditSession.stockColumn={id,key};stockRoomChange(id,key,Math.max(28,(stockRoomPrefs().modes['desktop'][id]?.[key]||stockRoomColumnWidth(id,key))+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?10:1)));document.querySelector('#sr-table-'+CSS.escape(id)+' [data-sr-column-resize="'+key+'"]')?.focus();},true);

// The room view uses the same draft, placement and save controls as the other pages.
const stockFocusGroup={
 id:'stock-focus-layout',name:'Stock · Disposition par pièce',selector:'#stockFocusWorkspace',
 items:'#stockRoomWelcome,#stockRoomNav,#stockRoomRail,#stockRoomCurrent',
 essential:true,mode:'desktop',visibleOverflow:['stockRoomWelcome','stockRoomNav']
};
sharedVisualGroups.push(stockFocusGroup);

const stockFocusSharedHitBefore=sharedHit;
sharedHit=function(el){
 if(el.closest('.sr-current :is([data-sr-col],.sr-heading)'))return null;
 const block=el.closest(stockFocusGroup.items);
 if(visualEditSession&&block?.closest(stockFocusGroup.selector)){
  return {key:'shared-item:'+stockFocusGroup.id+'|'+block.id,el:block};
 }
 return stockFocusSharedHitBefore(el);
};

function stockFocusOrderControls(rooms,tables){
 const options=(items,key)=>items.map(({id,name})=>'<option value="'+esc(id)+'" '+(id===visualEditSession.stockOrderSelection?.[key]?'selected':'')+'>'+esc(name)+'</option>').join('');
 const controls=(key,label,items)=>'<label class="visual-field">'+label+'<select data-sr-order="'+key+'">'+options(items,key)+'</select></label>'+
  '<button type="button" data-sr-order-step="'+key+'" data-step="-1">Monter</button> '+
  '<button type="button" data-sr-order-step="'+key+'" data-step="1">Descendre</button>';
 return '<details id="srOrderControls"><summary>Ordre des pièces et des rangements</summary>'+
  controls('rooms','Pièce à déplacer',rooms)+
  '<label class="visual-field">Pièce à afficher<select id="srOrderLocation">'+rooms.map(room=>'<option value="'+esc(room.id)+'" '+(room.id===stockRoomLocation().id?'selected':'')+'>'+esc(room.name)+'</option>').join('')+'</select></label>'+
  controls('tables','Rangement à déplacer',tables)+'</details>';
}

const stockFocusEditorBefore=renderVisualEditor;
renderVisualEditor=function(){
 stockFocusEditorBefore();
 const panel=$('#visualEditorPanel');
 if(!panel||!visualEditSession||page!=='Réserves'||visualViewportMode==='mobile')return;
 const group=sharedNodes(stockFocusGroup),box=document.createElement('div');
 box.id='srFocusEditor';
 panel.querySelector('.visual-editor-actions').before(box);
 if(!group)return;
 const places=stockRoomLocationList('desktop');
 const rooms=places.map(l=>({id:l.id,name:stockRoomLocationPresentation(l).name}));
 const tables=stockRoomOrderedTables(stockRoomState().tables.filter(t=>!t.deletedAt&&t.locationId===stockRoomLocation().id),'desktop')
  .filter(({style})=>!style.hidden).map(({table,style})=>({id:table.id,name:style.title||table.name}));
 box.innerHTML='<button type="button" id="srEditPlacement">Déplacer les blocs du Stock</button> '+
  '<button type="button" id="srResetLayout">Rétablir la disposition du Stock</button>'+
  stockFocusOrderControls(rooms,tables);
 box.querySelector('#srEditPlacement').onclick=()=>{
  selectVisualTarget('shared-group:'+stockFocusGroup.id);
  if(sharedConfig(group).layout!=='free')sharedActivate(group,'free');
 };
 box.querySelector('#srResetLayout').onclick=()=>{
  delete visualEditSession.draft.sharedCommandGroups?.[stockFocusGroup.id];
  const order=visualEditSession.draft.sharedCommandGroups?.['stock-room-navigation']?.modes?.desktop;
  if(order)delete order.order;
  for(const style of Object.values(stockRoomPrefs().modes.desktop))delete style.railOrder;
  stockRoomRender();
  selectVisualTarget('shared-group:'+stockFocusGroup.id);
 };
 const details=box.querySelector('#srOrderControls');
 details.open=!!visualEditSession.stockOrderOpen;
 details.ontoggle=()=>{
  if(visualEditSession&&details.isConnected)visualEditSession.stockOrderOpen=details.open;
 };
 box.querySelector('#srOrderLocation').onchange=e=>{
  visualEditSession.stockOrderOpen=true;
  stockRoomView(view=>view.locationId=e.target.value);
  stockRoomRender();
  renderVisualEditor();
  $('#srOrderLocation')?.focus();
 };
 for(const [key,items] of [['rooms',rooms],['tables',tables]]){
  const select=box.querySelector('[data-sr-order="'+key+'"]');
  const buttons=[...box.querySelectorAll('[data-sr-order-step="'+key+'"]')];
  const update=()=>{
   const index=select.selectedIndex;
   buttons.forEach(button=>button.disabled=index<0||!items[index+Number(button.dataset.step)]);
  };
  select.onchange=()=>{
   (visualEditSession.stockOrderSelection??={})[key]=select.value;
   update();
  };
  for(const button of buttons)button.onclick=()=>{
   const from=select.selectedIndex,step=Number(button.dataset.step),to=from+step;
   if(from<0||!items[to])return;
   [items[from],items[to]]=[items[to],items[from]];
   (visualEditSession.stockOrderSelection??={})[key]=items[to].id;
   visualEditSession.stockOrderOpen=true;
   if(key==='rooms'){
    const groups=visualEditSession.draft.sharedCommandGroups??={};
    const config=recipeGroupTools.clean(groups['stock-room-navigation'],{maxHeight:2400,minPosition:-2000,maxX:10000,maxY:10000});
    config.modes.desktop.order=items.map(({id})=>stockRoomLocationKey(places.find(place=>place.id===id)));
    groups['stock-room-navigation']=config;
   }else stockRoomSetTableOrder(items.map(({id})=>id),'desktop');
   stockRoomRender();
   renderVisualEditor();
   const next=panel.querySelector('[data-sr-order-step="'+key+'"][data-step="'+step+'"]');
   (next&&!next.disabled?next:panel.querySelector('[data-sr-order="'+key+'"]'))?.focus();
  };
  update();
 }
};
