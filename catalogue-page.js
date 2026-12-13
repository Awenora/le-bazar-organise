/* V2 catalogue controls backed by the shared V1 product records. */
(function(){
'use strict';
const model=window.BazarCatalogueFamille;
const state={search:'',store:'',aisle:'',place:''};
const fields={
 name:'Produit',brand:'Marque',purchaseFormat:'Contenu / format',purchaseUnit:'Conditionnement (unité d’achat)',
 store:'Magasin',family:'Rayon',defaultPlace:'Lieu de rangement',defaultTable:'Tableau de rangement',
 aliases:'Synonymes utiles',commercialReference:'Référence commerciale',commercialUrl:'Lien commercial'
};
const products=()=>data.shoppingCatalog||[];
const read=id=>products().find(p=>p.id===id);
const visible=()=>products().filter(model.selectable);
const deleted=()=>products().filter(p=>p.active===false&&model.selectable({...p,active:true}));
const sorted=items=>[...new Set(items.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr',{sensitivity:'base',numeric:true}));
const options=values=>sorted(values).map(v=>'<option value="'+esc(v)+'"></option>').join('');
const rooms=()=>familyState().locations.map(l=>[l,stockRoomLocationPresentation(l).name]);
const tables=place=>{
 const key=model.key(place),byId=new Map(rooms().map(([l,name])=>[l.id,[name,l.name].map(model.key)]));
 return (familyState().stockRooms?.tables||[]).filter(t=>!t.deletedAt&&(!key||byId.get(t.locationId)?.includes(key))).map(t=>stockRoomStyle(t).title||t.name);
};
const control=(key,label,list)=>'<label>'+label+'<select data-catalogue-filter="'+key+'"><option value="">Tous</option>'+
 sorted(list).map(v=>'<option '+(state[key]===v?'selected ':'')+'value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select></label>';
const heading=(name,buttons)=>'<div class="catalogue-dialog-heading"><h2>'+esc(name)+'</h2><div class="catalogue-tools">'+buttons+'</div></div>';
const close='<button type="button" data-family-close>Fermer</button>';
function place(p){return [p.defaultPlace,p.defaultTable].filter(Boolean).join(' → ');}
function rank(p,q){
 const name=familyShop.norm(p.name),text=familyShop.norm(q);
 const words=' '+name.replace(/[^a-z0-9]+/g,' ')+' ';
 if(name===text)return 0;
 if(name.startsWith(text+' '))return 1;
 if(words.includes(' '+text+' '))return 2;
 if(name.startsWith(text))return 3;
 if(name.includes(text))return 4;
 if(String(p.aliases||'').split(/[,;\n]/).some(s=>familyShop.norm(s)===text))return 5;
 return 6;
}
function draw(){
 const all=visible(),q=familyShop.norm(state.search);
 const rows=all.filter(p=>(!state.store||p.store===state.store)&&(!state.aisle||p.family===state.aisle)&&(!state.place||p.defaultPlace===state.place)&&
  (!q||familyShop.norm([p.name,p.brand,p.aliases,p.commercialReference,p.store,p.family,p.purchaseFormat].join(' ')).includes(q)));
 rows.sort((a,b)=>rank(a,q)-rank(b,q)||a.name.localeCompare(b.name,'fr'));
 $('#catalogue-count').textContent=rows.length+' sur '+all.length;
 const list=$('#catalogue-body');
 list.innerHTML=rows.map(p=>'<tr><td><button class="catalogue-product" data-catalogue-product="'+esc(p.id)+'">'+esc(p.name)+'</button>'+
  (p.brand?'<small>'+esc(p.brand)+'</small>':'')+'<small class="catalogue-mobile-details">'+esc([p.purchaseFormat||p.purchaseUnit,p.store,p.family,place(p)].filter(Boolean).join(' · '))+'</small></td>'+
  '<td>'+esc(p.purchaseFormat||p.purchaseUnit||'—')+'</td><td>'+esc(p.store||'—')+'</td><td>'+esc(p.family||'—')+'</td><td>'+esc(place(p)||'—')+'</td>'+
  '<td><button data-catalogue-product="'+esc(p.id)+'" aria-label="Ouvrir la fiche '+esc(p.name)+'">⋯</button></td></tr>').join('')||
  '<tr><td colspan="6">Aucun produit ne correspond à cette recherche.</td></tr>';
}
function renderPage(){
 const main=$('#main'),all=visible(),scrolled=main.querySelector('.catalogue-table-scroll')?.scrollTop||0;
 main.innerHTML='<section id="bazar-catalogue"><h2>Catalogue des produits</h2>'+
  '<div class="catalogue-tools catalogue-toolbar"><input id="catalogue-search" type="search" aria-label="Rechercher dans le catalogue" placeholder="Un produit, une marque, un synonyme…" value="'+esc(state.search)+'">'+
  '<button id="catalogue-add">＋ Ajouter</button><button id="catalogue-import">Importer un Excel</button><button id="catalogue-export">Exporter le catalogue</button></div>'+
  '<div class="catalogue-paper"><div class="catalogue-tools catalogue-filters">'+control('store','Magasin',all.map(p=>p.store))+control('aisle','Rayon',all.map(p=>p.family))+
  control('place','Rangement',all.map(p=>p.defaultPlace))+'<span id="catalogue-count" role="status"></span></div>'+
  '<div class="catalogue-table-scroll"><table><thead><tr><th>Produit</th><th>Conditionnement</th><th>Magasin</th><th>Rayon</th><th>Rangement habituel</th><th>Fiche</th></tr></thead><tbody id="catalogue-body"></tbody></table></div></div>'+
  '<div class="catalogue-tools catalogue-footer"><button id="catalogue-history">Historique des imports</button>'+(deleted().length?'<button id="catalogue-archived">Produits supprimés</button>':'')+'</div></section>';
 $('#catalogue-search').oninput=e=>{state.search=e.target.value;draw();};
 main.querySelectorAll('[data-catalogue-filter]').forEach(s=>s.onchange=()=>{state[s.dataset.catalogueFilter]=s.value;draw();});
 $('#catalogue-body').onclick=e=>{const b=e.target.closest('[data-catalogue-product]');if(b)edit(b.dataset.catalogueProduct);};
 $('#catalogue-add').onclick=()=>edit();
 $('#catalogue-import').onclick=importFile;
 $('#catalogue-export').onclick=exportFile;
 $('#catalogue-history').onclick=history;
 if($('#catalogue-archived'))$('#catalogue-archived').onclick=archived;
 draw();
 main.querySelector('.catalogue-table-scroll').scrollTop=scrolled;
}
function finish(){
 familyShop.invalidateProductReadCache();
 familyClose();
 if(page==='Catalogue')renderPage();
 else if(page==='Réserves')reserves();
 else if(page==='Courses')shopping();
}
function edit(id){
 id=window.BazarCatalogueReconciliation?.commercial(data,read(id))?.id||id;
 const p=id?structuredClone(read(id)):undefined;
 if(id&&(!p||p.active===false))return;
 const lists={
  store:[...familyStoreNames(),...visible().map(p=>p.store)],family:familyFamilies(),
  defaultPlace:[...rooms().map(([,name])=>name),...visible().map(p=>p.defaultPlace)],defaultTable:tables(p?.defaultPlace),
  purchaseFormat:visible().map(p=>p.purchaseFormat),purchaseUnit:visible().map(p=>p.purchaseUnit)
 };
 const input=([key,label])=>'<label>'+label+(key==='aliases'?'<textarea name="aliases" rows="2">'+esc(p?.aliases||'')+'</textarea>':
  '<input name="'+key+'" value="'+esc(p?.[key]||'')+'" '+(key==='name'?'required maxlength="180"':'')+(key==='commercialUrl'?' type="url"':'')+
  (lists[key]?' list="catalogue-options-'+key+'"':'')+'>')+'</label>'+
  (lists[key]?'<datalist id="catalogue-options-'+key+'">'+options(lists[key])+'</datalist>':'');
 const buttons='<button type="submit" form="catalogue-product-form">Enregistrer</button>'+
  (p?'<button type="button" id="catalogue-delete">Supprimer</button>':'')+close;
 const commercialLink=p?.commercialUrl&&/^https?:\/\//i.test(p.commercialUrl)?'<a href="'+esc(p.commercialUrl)+'" target="_blank" rel="noopener noreferrer">Ouvrir le lien commercial</a>':'';
 familyModal(heading(p?'Fiche produit':'Ajouter un produit',buttons)+'<form id="catalogue-product-form"><div class="catalogue-fields">'+
  Object.entries(fields).map(input).join('')+'</div>'+commercialLink+
  '<details><summary>Réapprovisionnement</summary>'+restockFields(p,false)+(p?.catalogueRestock?.enabled?'<p>Suggestion du catalogue · '+esc([p.catalogueRestock.threshold==null?'':('Seuil '+p.catalogueRestock.threshold),p.catalogueRestock.quantity==null?'':('Acheter '+p.catalogueRestock.quantity+' '+(p.catalogueRestock.unit||''))].filter(Boolean).join(' · '))+'</p>':'')+'</details>'+
  (p?'<button type="button" id="catalogue-send-stock">Ajouter au Stock</button>':'')+'</form>');
 const form=$('#catalogue-product-form');
 form.elements.defaultPlace.oninput=()=>{$('#catalogue-options-defaultTable').innerHTML=options(tables(form.elements.defaultPlace.value));};
 restockBindForm(form);
 if(p){
  $('#catalogue-send-stock').onclick=()=>stockSimpleAddInventory(read(id));
  $('#catalogue-delete').onclick=()=>confirmDelete(p);
 }
 form.onsubmit=e=>{
  e.preventDefault();
  const values=new FormData(form);let card={...p,id:p?.id||crypto.randomUUID(),catalogueReference:true};
  for(const key of Object.keys(fields))card[key]=String(values.get(key)||'').trim();
  card=model.commercialFields(card);
  card.catalogueOrigin=p?.catalogueOrigin||'manuel';
  card.aliases=[...new Set(card.aliases.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean))].join(', ');
  card.storeConfirmed=!!card.store;
  if(card.purchaseFormat!==p?.purchaseFormat){
   const pack=model.packSize(card.purchaseFormat);
   if(pack)card.purchasePack=pack;else delete card.purchasePack;
  }
  if(familyCommit(()=>{
   const c=p?.restock,mode=values.get('restockMode');
   if(mode==='automatic'&&!card.store)throw Error('Indique le magasin pour le renouvellement automatique.');
   if(c||mode==='automatic'){
    card.restock={...c,mode};
    if(mode==='automatic')Object.assign(card.restock,{threshold:Number(values.get('restockThreshold')),quantity:Number(values.get('restockQuantity')),
     unit:c?.unit||window.BazarCommercialCourses.purchaseUnit(window.BazarCommercialCourses.describe(card))});
   }
   model.saveCard(data,card,p);
   window.BazarCatalogueReconciliation?.applyHistorical(data);
  },false)){
   if(!p)Object.assign(state,{search:card.name,store:card.store,aisle:'',place:''});
   finish();
  }
 };
}
function confirmDelete(p){
 familyModal(heading('Supprimer '+p.name,close)+'<p>La fiche sera retirée du catalogue. Le stock, les réglages et l’historique liés à cette référence sont conservés.</p><button id="catalogue-confirm-delete">Supprimer la référence</button>');
 $('#catalogue-confirm-delete').onclick=()=>{if(familyCommit(()=>model.saveCard(data,{...p,active:false},p),false))finish();};
}
function archived(){
 const all=deleted();
 familyModal(heading('Produits supprimés',close)+'<div class="catalogue-import-lines">'+all.map(p=>'<div><strong>'+esc(p.name)+'</strong><button data-catalogue-restore="'+esc(p.id)+'">Restaurer</button></div>').join('')+'</div>');
 $('#dialog').querySelectorAll('[data-catalogue-restore]').forEach(b=>b.onclick=()=>{
  const p=read(b.dataset.catalogueRestore);
  if(p&&familyCommit(()=>model.saveCard(data,{...p,active:true},p),false))finish();
 });
}
function importFile(){
 familyModal(heading('Enrichir le catalogue',close)+'<p>Choisis ton fichier Excel. Les ajouts et modifications seront présentés avant enregistrement.</p><label>Fichier Excel ou dossier de rapprochement <input id="catalogue-excel-file" type="file" accept=".xlsx,.json"></label><p id="catalogue-import-feedback" role="status"></p>');
 const input=$('#catalogue-excel-file'),feedback=$('#catalogue-import-feedback');
 input.onchange=async()=>{
  const file=input.files[0];if(!file)return;
  feedback.textContent='Lecture du catalogue…';
  try{
   if(/\.json$/i.test(file.name)){
    if(file.size>2*1024*1024)throw Error('Le dossier dépasse 2 Mo.');
    const source=JSON.parse(await file.text());
    if(input.isConnected&&$('#dialog').open){if(source?.kind==='bazar-commercial-activation')previewActivation(source);else previewReconciliation(source);}
    return;
   }
   const {readExcel}=await import('./catalogue-familial-excel.mjs');
   const {rows}=await readExcel(file);
   if(input.isConnected&&$('#dialog').open)preview(rows,file.name);
  }catch(error){if(feedback.isConnected)feedback.textContent=error.message;}
 };
}
function previewActivation(source){
 const plan=model.planActivation(data,source);
 const products=new Set(plan.edits.filter(edit=>edit.group==='catalogue').map(edit=>edit.row.id));
 const stock=new Set(plan.edits.filter(edit=>edit.group==='stock').map(edit=>edit.row.id));
 familyModal(heading('Activer le catalogue et ses liaisons',close)+'<p>'+products.size+' fiches catalogue et '+stock.size+' lignes de Stock à mettre à jour. Les comptages et rangements sont conservés.</p>'+
  (plan.conflicts.length?'<p>'+esc(plan.conflicts.join(', '))+' ont changé depuis la préparation.</p>':'')+
  '<button type="button" id="catalogue-apply-activation" '+(plan.conflicts.length||!plan.edits.length?'disabled':'')+'>Appliquer les liaisons validées</button>');
 $('#catalogue-apply-activation').onclick=()=>{
  if(window.BazarCloud?.engine.state.conflicts.length){toast('Vérifie la synchronisation familiale avant de continuer.');return;}
  if(familyCommit(()=>{model.applyActivation(data,source);familyShop.invalidateProductReadCache();},false)){
   finish();toast('Catalogue activé. Synchronisation familiale en cours.');
  }
 };
}
function previewReconciliation(source){
 const reconciliation=window.BazarCatalogueReconciliation;
 const draft=structuredClone(data),report=reconciliation.apply(draft,source);
 const fingerprint=sourceData=>JSON.stringify([sourceData.shoppingCatalog,sourceData.inventory?.items]);
 const baseline=fingerprint(data);
 familyModal(heading('Vérifier le rapprochement',close)+'<p>'+report.commercial+' références commerciales · '+report.additional+' produits supplémentaires · '+report.merged+
  ' rapprochements fiables · '+report.household+' produits de la maison · '+report.historical+' fiches historiques conservées</p><p>'+report.links+' liens de Stock proposés · '+report.ambiguous+
  ' correspondances ambiguës laissées en attente</p><button id="catalogue-apply-reconciliation">Appliquer le rapprochement</button>');
 $('#catalogue-apply-reconciliation').onclick=()=>{
  if(familyCommit(()=>{
   if(fingerprint(data)!==baseline)throw Error('Le catalogue ou le Stock a changé. Refaire l’aperçu.');
   reconciliation.apply(data,source);
  },false)){finish();toast('Catalogue rapproché.');}
 };
}
function preview(rows,name,choices={}){
 const plan=model.plan(data,rows,{updateLinked:true,commercialOnly:true,choices});
 const added=plan.changes.filter(c=>!c.previous).length;
 const changes=plan.changes.map(c=>'<div><strong>'+esc(c.card.name)+'</strong><span>'+esc(c.previous?'Fiche complétée':'Nouvelle référence')+'</span></div>').join('');
 const pending=plan.pending.map(p=>'<label>'+esc(p.name)+' · '+esc(p.reason)+(p.candidates?'<select data-catalogue-choice="'+p.rowIndex+'"><option value="">Laisser en attente</option>'+
  p.candidates.map(id=>read(id)).filter(Boolean).map(p=>'<option value="'+esc(p.id)+'">'+esc([p.name,p.brand,p.purchaseFormat,p.store].filter(Boolean).join(' · '))+'</option>').join('')+
  '<option value="new">Créer une référence distincte</option></select>':'')+'</label>').join('');
 familyModal(heading('Vérifier l’import',close)+'<p>'+esc(name)+' · '+added+' ajouts · '+(plan.changes.length-added)+' modifications</p>'+
  (pending?'<details><summary>'+plan.pending.length+' rapprochements à vérifier</summary>'+pending+'</details>':'')+
  (changes?'<details><summary>Voir les fiches concernées</summary><div class="catalogue-import-lines">'+changes+'</div></details>':'')+
  '<p id="catalogue-preview-error" role="status"></p><button id="catalogue-apply" '+(plan.changes.length?'':'disabled')+'>Appliquer l’import</button>');
 $('#dialog').querySelectorAll('[data-catalogue-choice]').forEach(s=>s.onchange=()=>{
  try{preview(rows,name,{...choices,[s.dataset.catalogueChoice]:s.value});}
  catch(error){s.value='';$('#catalogue-preview-error').textContent=error.message;}
 });
 $('#catalogue-apply').onclick=()=>{
  if(familyCommit(()=>{
   const fresh=model.plan(data,rows,{updateLinked:true,commercialOnly:true,choices});
   const fingerprint=preview=>JSON.stringify(preview.changes.map(c=>[c.previous,{...c.card,id:c.previous?.id||null},c.stockIds]));
   if(fingerprint(fresh)!==fingerprint(plan))throw Error('Le catalogue a changé. Refaire l’aperçu.');
   model.apply(data,fresh);
   window.BazarCatalogueReconciliation?.applyHistorical(data);
   const entries=familyState().catalogueImports??=[];
   entries.push({id:crypto.randomUUID(),name,date:new Date().toISOString(),added,updated:fresh.changes.length-added,linked:0});
  },false)){finish();toast('Catalogue importé.');}
 };
}
function history(){
 const entries=familyState().catalogueImports||[],initial=familyState().imports?.[model.bridgeVersion];
 const pending=window.BazarCatalogueReconciliation?.planHistorical(data).pending||[];
 const review=pending.length?'<details><summary>'+pending.length+' anciens liens à confirmer</summary><ul>'+pending.map(({card,choices,reason})=>
  '<li>'+esc(card.name)+' · '+esc(reason)+' · '+esc(choices.map(p=>[p.name,p.brand,p.purchaseFormat,p.store].filter(Boolean).join(' / ')).join(' ou '))+'</li>').join('')+'</ul></details>':'';
 const source=initial?'<p>Catalogue de départ · '+initial.products+' lignes Excel · '+initial.linked+' rapprochements avec le Stock</p>'+
  (initial.pending?.length?'<details><summary>Rapprochements signalés à l’import</summary><ul>'+initial.pending.map(p=>'<li>'+esc(p.name)+' · '+esc(p.reason)+'</li>').join('')+'</ul></details>':''):'';
 familyModal(heading('Historique des imports',close)+review+source+(entries.length?'<div class="catalogue-import-lines">'+[...entries].reverse().map(e=>
  '<div><strong>'+esc(e.name)+'</strong><span>'+esc(new Date(e.date).toLocaleDateString('fr-FR')+' · '+e.added+' ajouts · '+e.updated+' fiches complétées · '+e.linked+' rapprochements')+'</span></div>').join('')+'</div>':'<p>Aucun import Excel enregistré.</p>'));
}
async function exportFile(){
 try{
  const {exportExcel}=await import('./catalogue-familial-excel.mjs');
  const url=URL.createObjectURL(await exportExcel(visible().map(model.excelRow)));
  const a=document.createElement('a');a.href=url;a.download='Catalogue_Bazar.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }catch(error){toast(error.message);}
}
window.BazarCataloguePage={render:renderPage,edit,confirmDelete};
})();
