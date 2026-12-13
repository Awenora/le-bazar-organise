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
 const pendingMeasurement=item=>item.purchaseNeedsInput||item.reviewOnly||item.replacementIssue||
  (!item.manual&&item.uses?.length&&(!Number.isFinite(coursePurchaseValue(item))||
   item.courseNote&&item.uses.some(use=>use.quantityMissing)));
 const measurementNote=item=>item.replacementIssue||item.courseNote||'Quantité à acheter à confirmer.';
 window.courseMeasurementReview=()=>{
  const wk=datekey(page==='Courses'?coursesWeek():week);
  return beforeItems().filter(item=>pendingMeasurement(item)&&!data.shoppingCaddie?.[wk]?.[item.identity]&&
   !data.shoppingExcluded?.[wk]?.[item.identity]&&!model.settled(data,wk,item))
   .map(item=>({...item,courseNote:measurementNote(item)}));
 };

 const reviewUnits=['pièce','g','kg','ml','cl','l','cuillère à café','cuillère à soupe','boîte','barquette','paquet','sachet','bouteille','brique','pot','pack','gousse','tranche','cube','portion','quartier','rondelle','poignée'];
 function reviewMeasure(label,suffix=''){
  return '<label>'+label+' <input name="quantity'+suffix+'" type="text" inputmode="decimal" placeholder="Quantité"></label>'+
   '<label>Unité <select name="unit'+suffix+'"><option value="">Choisir…</option>'+reviewUnits.map(unit=>'<option>'+unit+'</option>').join('')+'</select></label>';
 }
 const reviewActions=[['quantity','Renseigner la quantité'],['association','Associer un produit'],['home','Fait maison']];
 function reviewEditor(panel,item,use,action){
  const text=use.originalText||use.text,key=stockTools.key(text),measures=window.BazarRecipeMeasures;
  const replacements=window.BazarIngredientReplacements;
  const current=()=>data.ingredientReplacements?.recipes?.[use.recipeId]?.[key];
  const wk=datekey(coursesWeek());
  const needsCartConfirmation=()=>{
   const receipt=model.receipt(data,wk,item);
   return data.shoppingCaddie?.[wk]?.[item.identity]&&!receipt?.applied&&!receipt?.finalized;
  };
  const actions={
   quantity:()=>reviewMeasure('Pour la recette de '+esc(use.referencePortions||'base')),
   association:()=>'<label>Rechercher dans le Catalogue <input name="product" type="search"></label>'+
    '<label><input name="remember" type="checkbox"> Mémoriser pour les autres recettes</label>',
   home:()=>'<label>Recette maison (facultatif) <select name="homeRecipe"><option value="">Sans recette associée</option>'+
    (data.recipes||[]).filter(r=>r.id!==use.recipeId&&!r.freeMeal&&r.ingredients?.length)
     .sort((a,b)=>a.name.localeCompare(b.name,'fr')).map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+'</option>').join('')+'</select></label>'+
    '<div data-home-yield hidden>'+reviewMeasure('Rendement de la recette maison','Yield')+
    (use.quantityMissing?reviewMeasure('Besoin pour la recette de '+esc(use.referencePortions||'base')):'')+'</div>'
  };
  const form=document.createElement('form');
  form.className='course-review-form';
  form.innerHTML=actions[action]()+(needsCartConfirmation()?'<small>En enregistrant, cette ligne sera décochée pour vérifier l’achat après le recalcul.</small>':'')+
   '<div class="course-review-actions"><button type="submit" class="primary">Enregistrer</button>'+
   '<button type="button" data-review-cancel>Annuler</button></div><small role="alert"></small>';
  panel.replaceChildren(form);
  const field=name=>form.elements.namedItem(name);
  const error=form.querySelector('[role="alert"]');
  if(action==='quantity'){
   const saved=current()?.measurement;
   const readings=measures.ingredientAlternatives(text);
   const stated=readings.length===1?readings[0].originalQuantity:null;
   field('quantity').value=saved?.quantity??use.recipeQuantity??stated??'';
   const unit=stockTools.norm(saved?.unit||use.recipeUnit);
   field('unit').value=reviewUnits.find(candidate=>stockTools.norm(candidate)===unit)||'';
  }
  form.querySelector('[data-review-cancel]').onclick=()=>panel.replaceChildren();
  const input=field('product');
  let selection=null;
  if(input)catalogueProductInput(input,{choose:product=>{selection=product.id;input.value=product.name;}});
  input?.addEventListener('input',()=>{selection=null;});
  const homeSelect=field('homeRecipe');
  if(homeSelect){
   const home=current()?.homeRecipe;
   homeSelect.value=home?.recipeId||'';
   field('quantityYield').value=home?.quantity??'';
   field('unitYield').value=home?.unit||'';
   const showYield=()=>{form.querySelector('[data-home-yield]').hidden=!homeSelect.value;};
   homeSelect.onchange=showYield;showYield();
  }
  function measurement(suffix=''){
   const quantity=stockTools.amount(field('quantity'+suffix).value),unit=field('unit'+suffix).value;
   if(!measures.confirmedMeasurement(quantity,unit))throw Error('Indique une quantité positive et son unité.');
   return {quantity,unit};
  }
  form.onsubmit=event=>{
   event.preventDefault();
   if(pendingCartChanges.size){error.textContent='La coche est en cours d’enregistrement. Réessaie dans un instant.';return;}
   const r=recipe(use.recipeId);
   if(!r?.ingredients?.some(line=>measures.ingredientParts(line).includes(text))){
    error.textContent='Cet ingrédient a changé. Actualise les Courses avant de le corriger.';return;
   }
   const before=current();
   let rule;
   try{
    if(action==='quantity'){
     const existing=replacements.validRule(data,before)&&!before.disabled&&before.kind!=='home'?before:{kind:'measurement'};
     rule={...existing,measurement:measurement()};
    }
    if(action==='association'){
     if(!selection||!familyShop.officialReference(data,selection))throw Error('Choisis une référence dans les résultats du Catalogue.');
     const target={type:'catalog',id:selection};
     const previous=before?.target?.type==='catalog'&&familyShop.officialReference(data,before.target.id)?.id===selection?before:null;
     rule={...(previous||{}),kind:'association',target,...(before?.measurement?{measurement:before.measurement}:{})};
    }
    if(action==='home'){
     rule={kind:'home',...(before?.measurement?{measurement:before.measurement}:{})};
     if(homeSelect.value){
      if(!replacements.canLinkHome(data,use.recipeId,homeSelect.value,stockTools))throw Error('Choisis une recette maison qui ne dépend pas de cet ingrédient dans cette recette.');
      const yieldValue=measurement('Yield');
      const need=use.quantityMissing?measurement():{quantity:use.recipeQuantity,unit:use.recipeUnit};
      const source=measures.confirmedMeasurement(need.quantity,need.unit),target=measures.confirmedMeasurement(yieldValue.quantity,yieldValue.unit);
      if(!source||!(window.BazarCoursesOrganisation.convert(source.quantity,source.unit,target.unit,null,null,stockTools)>0)){
       throw Error('Indique le rendement dans une unité compatible avec le besoin de la recette.');
      }
      rule.homeRecipe={recipeId:homeSelect.value,...yieldValue};
      if(use.quantityMissing)rule.measurement=need;
     }
    }
   }catch(e){error.textContent=e.message;return;}
   const uncheck=needsCartConfirmation();
   if(familyCommit(()=>{
    replacements.put(data,use.recipeId,text,'recipe',rule,stockTools);
    if(field('remember')?.checked)replacements.put(data,use.recipeId,text,'habitual',{kind:'association',target:rule.target},stockTools);
    // Apply this correction to the affected planned uses with an older one-meal decision.
    for(const entry of item.uses||[]){
     if(entry.recipeId!==use.recipeId||stockTools.key(entry.originalText||entry.text)!==key)continue;
     const meal=data.plans?.[entry.date]?.[entry.slot],rules=meal?.ingredientReplacements;
     if(meal?.recipeId===use.recipeId&&Object.hasOwn(rules||{},key)){
      if(action==='quantity'&&!['home','measurement'].includes(rules[key]?.kind)&&replacements.validRule(data,rules[key])&&!rules[key].disabled){
       rules[key]={...rules[key],measurement:rule.measurement};
      }else delete rules[key];
     }
    }
    if(uncheck)courseList.setChecked(data,wk,item,false);
   },false)){
    if(uncheck)lastCartCheck=null;
    refreshCoursesAtPosition();
    toast('Correction enregistrée pour '+r.name+'.');
   }else error.textContent='La correction n’a pas été enregistrée.';
  };
  form.querySelector('input,select')?.focus();
 }
 function attachReviewActions(details,item){
  if(!item.uses?.length)return;
  // Build controls and open the Catalogue only when requested, independently of cart selection.
  function showActions(){
   if(!details.open)return;
   details.removeEventListener('toggle',showActions);
   const uses=[...new Map(item.uses.map(use=>[JSON.stringify([use.recipeId,use.originalText||use.text]),use])).values()];
   for(const use of uses){
    const block=document.createElement('div'),buttons=document.createElement('div'),panel=document.createElement('div');
    buttons.className='course-review-actions';
    if(uses.length>1){
     const label=document.createElement('strong');label.textContent=use.name+' · '+(use.originalText||use.text);block.append(label);
    }
    for(const [action,label] of reviewActions){
     const button=document.createElement('button');button.type='button';button.textContent=label;
     button.onclick=()=>reviewEditor(panel,item,use,action);buttons.append(button);
    }
    block.append(buttons,panel);details.append(block);
   }
  }
  details.addEventListener('toggle',showActions);
 }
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
   if(pending&&!visualEditSession)attachReviewActions(details,item);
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
