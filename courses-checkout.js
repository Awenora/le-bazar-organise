(function(){'use strict';
 const model=window.BazarCourseCheckout;
 function status(items=shoppingItems(),wk=datekey(coursesWeek())){
  const count=courseCartCounts(items,wk);
  return {wk,items,count,pending:model.pending(data,wk,items)};
 }
 window.updateCourseCheckout=function(items,wk){
  if(page!=='Courses')return;
  const toolbar=document.querySelector('.courses-list-toolbar');if(!toolbar)return;
  let button=document.getElementById('courseCheckout');
  if(!button){
   button=document.createElement('button');button.type='button';button.id='courseCheckout';
   button.onclick=openCheckout;toolbar.append(button);
  }
  const {wk:activeWeek,count,pending}=status(items,wk);
  button.disabled=!!visualEditSession||!pending.length||!!pendingCartChanges.size;
  const completed=!count.remaining&&!pending.length&&Object.values(data.shoppingStockReceipts?.[activeWeek]||{}).some(receipt=>receipt?.finalized===true);
  button.textContent=completed?'Caddie validé ✓':'Valider mon caddie';
  button.title='Enregistrer les articles cochés dans le Stock';
 };
 function openCheckout(){
  if(visualEditSession||pendingCartChanges.size)return;
  const {wk,items,count,pending}=status();
  if(!pending.length)return;
  const tables=stockRoomState().tables.filter(t=>!t.deletedAt);
  const places=familyState().locations;
  const tableName=t=>(places.find(l=>l.id===t.locationId)?.name||'Stock')+' · '+t.name;
  modal('<h2>Valider mon caddie</h2><p>Les quantités achetées seront ajoutées au Stock. Vérifie leur rangement et leur unité.</p><form id="courseCheckoutForm">'+pending.map((item,index)=>{
   const receipt=model.receipt(data,wk,item);
   if(receipt?.applied)return '<p>'+esc(item.name)+' : déjà ajouté au Stock, ne sera pas compté deux fois.</p>';
   const rows=model.matches(data,item).filter(r=>tables.some(t=>t.id===r.tableId));
   return '<fieldset data-checkout-row="'+index+'"><legend>'+esc(item.name)+'</legend><label class="field">Ranger dans<select data-checkout-destination required><option value="">Choisir…</option>'+rows.map(r=>'<option value="stock:'+esc(r.id)+'">'+esc(tableName(tables.find(t=>t.id===r.tableId))+' · '+r.name)+'</option>').join('')+tables.map(t=>'<option value="table:'+esc(t.id)+'">'+esc(tableName(t)+' · nouveau produit')+'</option>').join('')+'</select></label><label class="field">Quantité achetée à ajouter<input data-checkout-quantity type="number" min="0.00000001" step="any" required></label><label class="field">Unité<input data-checkout-unit required placeholder="kg, paquet, pièce…"></label><label class="field" data-checkout-current-label hidden>Stock actuel avant cet achat<input data-checkout-current type="number" min="0" step="any"></label></fieldset>';
  }).join('')+'<p role="alert" id="courseCheckoutError" hidden></p><button type="submit">Valider et mettre le Stock à jour</button> <button type="button" id="courseCheckoutCancel">Annuler</button></form>');
  const form=document.getElementById('courseCheckoutForm');
  for(const field of form.querySelectorAll('[data-checkout-row]')){
   const item=pending[Number(field.dataset.checkoutRow)],select=field.querySelector('[data-checkout-destination]');
   const candidates=model.matches(data,item).filter(r=>tables.some(t=>t.id===r.tableId));
   if(candidates.length===1)select.value='stock:'+candidates[0].id;
   else if(!candidates.length){
    const product=model.productOf(data,item);
    const known=tables.filter(t=>product?.defaultTable&&familyShop.norm(t.name)===familyShop.norm(product.defaultTable)&&
     (!product.defaultPlace||places.some(p=>p.id===t.locationId&&familyShop.norm(p.name)===familyShop.norm(product.defaultPlace))));
    if(known.length===1)select.value='table:'+known[0].id;
   }
   function configure(){
    const row=select.value.startsWith('stock:')?data.inventory.items.find(r=>r.id===select.value.slice(6)):null;
    const defaults=model.defaults(data,item,row),quantity=field.querySelector('[data-checkout-quantity]'),unit=field.querySelector('[data-checkout-unit]');
    quantity.value=defaults.quantity??'';unit.value=defaults.unit;
    unit.readOnly=!!defaults.unit&&!!(row||model.productOf(data,item));
    const current=field.querySelector('[data-checkout-current]'),unknown=!!row&&!Number.isFinite(row.quantity);
    current.required=unknown;current.value='';field.querySelector('[data-checkout-current-label]').hidden=!unknown;
   }
   select.onchange=configure;configure();
  }
  document.getElementById('courseCheckoutCancel').onclick=()=>document.getElementById('dialog').close();
  form.onsubmit=event=>{
   event.preventDefault();if(!form.reportValidity())return;
   const choices={};
   for(const field of form.querySelectorAll('[data-checkout-row]')){
    const destination=field.querySelector('[data-checkout-destination]').value;
    choices[pending[Number(field.dataset.checkoutRow)].identity]={stockId:destination.startsWith('stock:')?destination.slice(6):null,
     tableId:destination.startsWith('table:')?destination.slice(6):null,quantity:field.querySelector('[data-checkout-quantity]').valueAsNumber,
     unit:field.querySelector('[data-checkout-unit]').value,current:field.querySelector('[data-checkout-current]').valueAsNumber};
   }
   const current=status();
   const selection=items=>JSON.stringify(items.map(item=>[item.identity,item.recipeNeeds]));
   if(current.wk!==wk||selection(current.pending)!==selection(pending)){toast('Le caddie a changé. Rouvre-le pour vérifier les achats.');return;}
   if(familyCommit(()=>model.validate(data,wk,current.items,choices),false)){
    lastCartCheck=null;document.getElementById('dialog').close();
    refreshCoursesAtPosition();toast(window.BazarCloud?'Caddie enregistré sur cet appareil. Synchronisation en cours.':'Caddie validé : le Stock est à jour.');
   }else{
    const error=document.getElementById('courseCheckoutError');error.hidden=false;
    error.textContent='Le caddie n’a pas été validé. Vérifie les quantités et le rangement, puis réessaie.';
   }
  };
 }
 const beforeItems=shoppingItems;
 const pendingMeasurement=item=>item.purchaseNeedsInput||item.reviewOnly||
  (!item.manual&&item.uses?.length&&!Number.isFinite(coursePurchaseValue(item)));
 const measurementNote=item=>item.courseNote||'Quantité à acheter à confirmer.';
 window.courseMeasurementReview=()=>{
  const wk=datekey(page==='Courses'?coursesWeek():week);
  return beforeItems().filter(item=>pendingMeasurement(item)&&!data.shoppingCaddie?.[wk]?.[item.identity]&&
   !data.shoppingExcluded?.[wk]?.[item.identity]&&!model.settled(data,wk,item))
   .map(item=>({...item,courseNote:measurementNote(item)}));
 };
 function showLineNotes(){
  const items=shoppingItems();
  for(const row of document.querySelectorAll('.courses-line[data-course-index]')){
   const item=items[Number(row.dataset.courseIndex)],product=row.querySelector('.courses-product');
   if(!item||!product)continue;
   const pending=pendingMeasurement(item),estimates=item.culinaryEstimateNotes||[];
   if(!pending&&!estimates.length)continue;
   const details=document.createElement('details'),label=document.createElement('summary'),note=document.createElement('small');
   details.className='course-measurement-note';
   label.textContent=pending?'À vérifier':'Estimation';
   label.setAttribute('aria-label',label.textContent+' : '+item.name);
   note.textContent=[pending?measurementNote(item):'',estimates.length?'Repères culinaires : '+estimates.join(' · '):''].filter(Boolean).join(' · ');
   details.append(label,note);
   product.append(details);
  }
 }
 function updateReview(){
  if(page!=='Courses')return;
  const toolbar=document.querySelector('.courses-list-toolbar');if(!toolbar)return;
  const rules=window.BazarAutomaticRestock?.review?.()||[];
  const planned=new Set(shoppingItems().filter(item=>item.automaticRestock&&Number.isFinite(item.purchaseDisplay?.quantity)&&item.purchaseDisplay.unit)
   .map(item=>item.catalogId).filter(Boolean));
  const pendingRules=rules.filter(item=>!planned.has(item.catalogId));
  const plannedRules=rules.filter(item=>planned.has(item.catalogId));
  const items=[...pendingRules,...plannedRules];
  let button=document.getElementById('courseReviewButton');
  if(!items.length){button?.remove();return;}
  if(!button){button=document.createElement('button');button.type='button';button.id='courseReviewButton';
   button.dataset.siteVisualKey='course:control-review';toolbar.append(button);}
  button.textContent='Comptages Restock';
  button.onclick=()=>{
   const action=(item,index,label)=>'<details><summary>'+esc(item.name)+'</summary><p>'+esc(item.courseNote||'Quantité à préciser.')+'</p>'+
    '<button type="button" data-course-review="'+index+'">'+label+'</button></details>';
   familyModal('<h2>Comptages Restock</h2>'+pendingRules.map((item,index)=>action(item,index,'Voir le Stock')).join('')+
    (plannedRules.length?'<details><summary>Achats déjà prévus · comptage à confirmer</summary>'+plannedRules.map((item,index)=>action(item,pendingRules.length+index,'Voir le Stock')).join('')+'</details>':'')+
    '<button data-family-close>Fermer</button>');
   document.querySelectorAll('[data-course-review]').forEach(control=>control.onclick=event=>{
    event.stopPropagation();
    const index=Number(control.dataset.courseReview),item=items[index];
    familyClose();document.querySelector('#globalNav [data-page="Réserves"]')?.click();
    const search=document.getElementById('srSearch');if(search){search.value=item.name;search.dispatchEvent(new Event('input',{bubbles:true}));}
   });
  };
 }
 shoppingItems=function(...args){const wk=datekey(page==='Courses'?coursesWeek():week),items=beforeItems.apply(this,args);return items.filter(item=>(page==='Courses'||item.purchaseNeedsInput||data.shoppingCaddie?.[wk]?.[item.identity]||!pendingMeasurement(item))&&!model.settled(data,wk,item,datekey(monday(today))));};
 const beforeShopping=shopping;
 shopping=function(...args){return withCourseReadPhase(()=>{const result=beforeShopping.apply(this,args);updateCourseCheckout();updateReview();if(page==='Courses')showLineNotes();return result;});};
})();
