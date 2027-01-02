/* Recipe view and calendar memory. Original recipes and shopping calculations are unchanged. */
const recipeMemory={
 events(id){return Object.entries(data.plans||{}).flatMap(([date,slots])=>planningMeals.entries(slots).filter(([,m])=>m.recipeId===id).map(([slot,m])=>({date,slot,meal:m}))).sort((a,b)=>a.date.localeCompare(b.date));},
 days(){return Math.max(0,Math.min(3650,Number(data.recipeMemory?.repeatDays??30)));},
 distance(a,b){return Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);},
 last(id,asof=datekey(new Date())){return this.events(id).filter(e=>e.date<=asof).at(-1)||null;},
 warning(id,date,slot){if(recipe(id)?.pauseCuisine)return '';const event=this.events(id).filter(e=>!(e.date===date&&e.slot===slot)).map(e=>({...e,gap:Math.abs(this.distance(date,e.date))})).filter(e=>e.gap<=this.days()).sort((a,b)=>a.gap-b.gap)[0];return this.days()&&event?'Déjà prévue le '+this.format(event.date)+' · '+event.gap+' jour'+(event.gap===1?'':'s')+' d’écart.':'';},
 format(date){return new Date(date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});},
 compare(a,b){const x=this.last(a)?.date||'',y=this.last(b)?.date||'';return x.localeCompare(y)||recipe(a)?.name.localeCompare(recipe(b)?.name||'','fr')||0;}
};
function recipeSheetStyle(){return {width:700,height:0,alpha:94,fontSize:16,radius:18,background:'#fff5e5',color:'#493322',spacing:18,fontFamily:'Segoe UI',photoHeight:230,titleSize:26,showHistory:true,showBooks:true,...(visualEditSession?.draft||data.visualPreferences).recipeSheet};}
function recipeSheetApply(){const dialog=document.querySelector('#dialog.rs-sheet,#dialog.rs-plan');if(!dialog)return;const p=recipeSheetStyle(),hex=p.background,rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));Object.assign(dialog.style,{width:Math.min(p.width,dialog.classList.contains('rs-plan')?560:1100,innerWidth-20)+'px',height:p.height&&!dialog.classList.contains('rs-plan')?Math.min(p.height,innerHeight-24)+'px':'auto',background:'rgba('+rgb.join(',')+','+p.alpha/100+')',color:p.color,fontSize:p.fontSize+'px',borderRadius:p.radius+'px',padding:p.spacing+'px',fontFamily:p.fontFamily+', sans-serif'});const image=dialog.querySelector('img.hero');if(image)image.style.height=p.photoHeight+'px';const title=dialog.querySelector('h2');if(title)title.style.fontSize=p.titleSize+'px';const history=dialog.querySelector('.rs-history'),books=dialog.querySelector('.rs-books');if(history)history.hidden=!p.showHistory;if(books)books.hidden=!p.showBooks;}
function recipeSheetDialogClass(name){const d=$('#dialog');if(d.rsCloseCleanup)d.removeEventListener('close',d.rsCloseCleanup);d.classList.remove('rs-sheet','rs-plan');d.classList.add(name);const old=d.rsOriginalStyle||{width:d.style.width,height:d.style.height,background:d.style.background,color:d.style.color,fontSize:d.style.fontSize,borderRadius:d.style.borderRadius,padding:d.style.padding};d.rsOriginalStyle=old;recipeSheetApply();d.rsCloseCleanup=()=>{if(d.open)return;d.classList.remove('rs-sheet','rs-plan');Object.assign(d.style,old);d.removeEventListener('close',d.rsCloseCleanup);delete d.rsCloseCleanup;delete d.rsOriginalStyle;};d.addEventListener('close',d.rsCloseCleanup);}
const recipeSheetModalBefore=modal;
modal=function(html){if(visualEditSession?.key!=='recipe-sheet')return recipeSheetModalBefore(html);const d=$('#dialog');if(d.open)d.close();d.innerHTML='<button type="button" class="close" aria-label="Fermer">✕</button>'+html;d.querySelector('.close').onclick=()=>d.close();d.show();};
function recipeSheetMeta(r){
 const meals=(r.categories||[]).filter(c=>['midi','soir'].includes(c.toLocaleLowerCase('fr')));
 return r.portions+' portions'+(meals.length?' · '+meals.join(' / '):'');
}
const recipeEditDialog=$('#dialog');
let recipeSheetRefresh=null;
function canLeaveRecipeEdits(event){
 const edit=recipeEditDialog.recipeSheetEdits;
 if(!edit?.button.isConnected)return;
 if(edit.saving||edit.dirty()&&!confirm('Quitter la fiche sans enregistrer les changements ?')){
  event.preventDefault();
  event.stopImmediatePropagation();
 }
}
recipeEditDialog.addEventListener('cancel',canLeaveRecipeEdits);
recipeEditDialog.addEventListener('click',event=>{
 if(event.target.closest('.close,#rsPlan,#editRecipe,[data-recipe-delete],.ingredient-replacement-access'))canLeaveRecipeEdits(event);
},true);
recipeEditDialog.addEventListener('close',()=>{
 if(recipeEditDialog.open)return;
 delete recipeEditDialog.recipeSheetEdits;
 const refresh=recipeSheetRefresh;
 recipeSheetRefresh=null;
 if(!refresh)return;
 requestAnimationFrame(()=>setTimeout(()=>{
  if(page!==refresh.page||tab!==refresh.tab)return;
  const catalogRoot=page==='Recettes'?$('#catalog'):page==='À table !'&&tab==='Recettes'?$('#side.catalog-side'):null;
  if(catalogRoot&&refresh.categories)catalog(catalogRoot);
  else if(page==='Carnets'&&refresh.books)notebooks();
  else if(page==='Courses'&&refresh.routing)shopping();
 },0));
});
function bindRecipeSheetEdits(dialog,r,commands,meta){
 const controls=[...dialog.querySelectorAll('[data-cat],[data-rs-book],[data-recipe-routing]')];
 if(!controls.length)return;
 const value=control=>control.type==='checkbox'?control.checked:control.value;
 const baseline=new Map(controls.map(control=>[control,value(control)]));
 const changed=()=>controls.filter(control=>value(control)!==baseline.get(control));
 const button=document.createElement('button'),status=document.createElement('span');
 button.type='button';button.id='rsSaveRecipe';button.textContent='Enregistrer';button.disabled=true;
 status.className='rs-save-status';status.setAttribute('role','status');
 commands.insertBefore(button,commands.querySelector('.rs-secondary-menu'));
 commands.append(status);
 const edit={button,dirty:()=>changed().length>0,saving:false};
 dialog.recipeSheetEdits=edit;
 for(const control of controls)control.onchange=()=>{
  button.disabled=edit.saving||!edit.dirty();
  status.textContent='';
 };
 button.onclick=()=>{
  const updates=changed();
  if(!updates.length||edit.saving)return;
  edit.saving=true;button.disabled=true;status.textContent='Enregistrement…';
  for(const control of controls)control.disabled=true;
  requestAnimationFrame(()=>setTimeout(()=>{
   const beforeRecipe={categories:r.categories,favorites:r.favorites,books:r.books};
   const fields=['categoryExclusions','productFamilies','shoppingRouting','visualPreferences'];
   const beforeData=Object.fromEntries(fields.map(key=>[key,structuredClone(data[key])]));
   const refresh={page,tab,categories:false,books:false,routing:false};
   for(const control of updates){
    if(control.hasAttribute('data-cat')){
     recipeCategoryRules.set(data,r,control.dataset.cat,control.checked);
     refresh.categories=true;
    }else if(control.hasAttribute('data-rs-book')){
     const entry=notebookEntries().find(n=>n.id===control.dataset.rsBook);
     if(!entry)continue;
     const field=entry.book?'books':'favorites';
     r[field]=[...(r[field]||[]).filter(id=>id!==entry.id),...(control.checked?[entry.id]:[])];
     refresh.books=true;
    }else{
     setRecipeIngredientFamily(r.ingredients[Number(control.dataset.recipeRouting)],control.value);
     refresh.routing=true;
    }
   }
   if(save()){
    for(const control of updates)baseline.set(control,value(control));
    meta.textContent=recipeSheetMeta(r);
    if(recipeSheetRefresh?.page===page&&recipeSheetRefresh.tab===tab){
     for(const key of ['categories','books','routing'])recipeSheetRefresh[key]||=refresh[key];
    }else recipeSheetRefresh=refresh;
    status.textContent='Enregistré.';
   }else{
    for(const [key,previous] of Object.entries(beforeRecipe)){
     if(previous===undefined)delete r[key];else r[key]=previous;
    }
    for(const key of fields){
     if(beforeData[key]===undefined)delete data[key];else data[key]=beforeData[key];
    }
    status.textContent='Enregistrement impossible. Réessaie.';
   }
   edit.saving=false;
   for(const control of controls)control.disabled=false;
   button.disabled=!edit.dirty();
  },0));
 };
}
const recipeSheetOpenBefore=openRecipe;
openRecipe=function(id){recipeSheetOpenBefore(id);const r=recipe(id);if(!r)return;const d=$('#dialog'),photo=d.querySelector('img.hero'),edit=d.querySelector('#editRecipe'),remove=d.querySelector('[data-recipe-delete]'),origin=d.querySelector('a.recipe-origin'),categories=d.querySelector('[data-cat]')?.closest('.filters'),list=d.querySelector('[data-stock-recipe-ingredients]'),extra=[...d.querySelectorAll('details.meal-options')];const close=d.querySelector(':scope>.close');d.replaceChildren();const top=document.createElement('header');top.className='rs-top';top.innerHTML='<span>Fiche recette</span>';if(close)top.append(close);d.append(top);if(photo)d.append(photo);const title=document.createElement('h2');title.textContent=r.name;d.append(title);const meta=document.createElement('p');meta.className='rs-meta';meta.textContent=recipeSheetMeta(r);d.append(meta);const commands=document.createElement('div');commands.className='rs-primary-actions';const plan=document.createElement('button');plan.type='button';plan.className='primary';plan.textContent='Prévoir ce plat';plan.id='rsPlan';plan.onclick=()=>editMeal(datekey(new Date()),planningMeals.newSlot(),id);commands.append(plan);const menu=document.createElement('details');menu.className='rs-secondary-menu';menu.innerHTML='<summary aria-label="Actions de la recette" title="Actions de la recette">⋯</summary><div></div>';const items=menu.querySelector('div');for(const n of [edit,remove])if(n)items.append(n);menu.onkeydown=e=>{if(e.key==='Escape'&&menu.open){e.preventDefault();e.stopPropagation();menu.open=false;}};commands.append(menu);d.append(commands);if(origin)d.append(origin);
 const events=recipeMemory.events(id),past=recipeMemory.last(id),future=events.find(e=>e.date>datekey(new Date())),year=datekey(new Date()).slice(0,4),history=document.createElement('details');history.className='rs-history';history.innerHTML='<summary>'+esc(past?'Dernière fois au planning : '+recipeMemory.format(past.date):future?'Prévue le '+recipeMemory.format(future.date):'Jamais prévue')+'</summary><small>'+events.filter(e=>e.date.startsWith(year)).length+' fois au planning en '+year+' · repas planifiés, sans confirmation de préparation</small>'+events.map(e=>'<div>'+esc(recipeMemory.format(e.date))+(planningMeals.label(e.slot,e.meal)?' · '+esc(planningMeals.label(e.slot,e.meal)):'')+'</div>').join('');d.append(history);
 if(r.pauseCuisine){
  top.querySelector('span').textContent='Pause cuisine';
  meta.remove();
  if(r.pauseCuisineArchived)commands.remove();
  else{
   plan.textContent='Prévoir ce repas';
   if(edit)edit.textContent='Modifier la fiche';
   if(remove){remove.textContent='Supprimer la fiche';remove.setAttribute('aria-label','Supprimer la fiche');}
  }
  recipeSheetDialogClass('rs-sheet');return;
 }
 const books=document.createElement('details');books.className='rs-books';books.innerHTML='<summary>Dans mes carnets</summary><div>'+notebookEntries().map(n=>'<label><input type="checkbox" data-rs-book="'+esc(n.id)+'" '+((n.book?r.books||[]:r.favorites||[]).includes(n.id)?'checked':'')+'> '+esc(n.name)+'</label>').join('')+'</div>';d.append(books);
 const ingredientTitle=document.createElement('h3');
 ingredientTitle.textContent='Ingrédients';
 d.append(ingredientTitle);
 if(list){
  list.classList.add('rs-ingredients');
  const rows=[...list.children],sections=r.ingredientHeadings||[];
  const appendHeading=text=>{
   const li=document.createElement('li'),heading=document.createElement('h4');
   li.className='rs-ingredient-heading';
   heading.textContent=text;li.append(heading);list.append(li);
  };
  list.replaceChildren();
  rows.forEach((li,i)=>{
   for(const section of sections)if(section.before===i)appendHeading(section.text);
   const text=r.ingredients[i],legacyHeading=BazarRecipeMeasures.ingredientHeading(text);
   if(legacyHeading){appendHeading(legacyHeading);return;}
   const p=stockTools.parseIngredient(text),button=li.querySelector('.ingredient-replacement-access'),state=li.querySelector('.stock-sufficient');
   const quantity=document.createElement('span'),unit=document.createElement('span'),name=document.createElement('span'),availability=document.createElement('span');
   li.dataset.rsIngredientIndex=i;availability.className='rs-stock-status';
   quantity.className='rs-qty';unit.className='rs-unit';name.className='rs-ingredient-name';
   quantity.textContent=p.quantity===null?'':String(p.quantity).replace('.',',');
   unit.textContent=p.quantity===null?'':p.unit;
   name.textContent=p.name;
   if(state)availability.append(state);
   li.replaceChildren(quantity,unit,name,availability);
   if(button){
    button.title=button.getAttribute('aria-label')||'Associer mon produit';
    button.textContent='↔';li.append(button);
   }
   list.append(li);
  });
  for(const section of sections)if(section.before===rows.length)appendHeading(section.text);
  d.append(list);
 }
 const prep=document.createElement('section');
 prep.className='rs-preparation';
 prep.innerHTML='<h3>Préparation</h3>'+BazarRecipeWriting.preparation(r.steps)+(r.notes?'<p class="rs-recipe-notes">'+esc(r.notes)+'</p>':'');
 d.append(prep);
 if(categories){const section=document.createElement('details');section.className='rs-categories';section.innerHTML='<summary>Catégories de la recette</summary>';section.append(categories);d.append(section);}if(extra.length){const options=document.createElement('details');options.className='rs-recipe-options';options.innerHTML='<summary>Options des courses</summary>';extra.forEach(n=>options.append(n));d.append(options);}bindRecipeSheetEdits(d,r,commands,meta);recipeSheetDialogClass('rs-sheet');};
function bindPlannedCookChoice(form){
 const picker=form.querySelector('#mealcook'),field=picker.closest('label');
 const summary=field.closest('details').querySelector(':scope>summary'),group=document.createElement('fieldset');
 group.className='rs-cook-choices';
 group.innerHTML='<legend>Qui cuisine ?</legend><div>'+[...picker.options].map(option=>
  '<label><input type="radio" name="plannedCook" value="'+esc(option.value)+'"><span>'+
  avatar(option.value)+' '+esc(option.textContent)+'</span></label>'
 ).join('')+'</div>';
 field.before(group);
 field.hidden=true;
 const choices=[...group.querySelectorAll('input')];
 function update(){
  for(const choice of choices)choice.checked=choice.value===picker.value;
  summary.innerHTML=avatar(picker.value)+' '+esc(displayName(picker.value))+' · Modifier les détails';
 }
 group.addEventListener('change',event=>{
  picker.value=event.target.value;
  picker.dispatchEvent(new Event('change'));
 });
 picker.addEventListener('change',update);
 update();
}
const recipeSheetMealBefore=editMeal;
editMeal=function(date,slot,preselect){
 recipeSheetMealBefore(date,slot,preselect);
 const form=$('#mealform');
 if(!form)return;
 const d=$('#dialog'),r=recipe($('#mealrecipe').value),existing=data.plans[date]?.[slot],editing=!!existing?.recipeId;
 d.querySelector('h2').textContent=editing?'Modifier le repas':'Prévoir ce plat';
 if(editing)bindPlannedCookChoice(form);
 const fields=document.createElement('div');
 fields.className='rs-plan-fields';
 const portions=existing?.recipeId===r?.id?existing?.portions||r?.portions||4:r?.portions||4;
 fields.innerHTML='<label>Date<input type="date" id="rsMealDate" required value="'+esc(date)+'" '+(editing?'disabled':'')+'></label>'+
  planningPeriodInput('rsMealSlot',planningMeals.label(slot,existing))+
  '<label>Portions<input id="rsMealPortions" type="number" min="1" max="100" step="1" required value="'+esc(portions)+'"></label>';
 form.prepend(fields);
 const options=document.createElement('details');
 options.className='rs-shopping-options';
 options.innerHTML='<summary>Options des courses</summary>';
 form.querySelectorAll('#mealIngredients,#mealShoppingExceptions,#mealProductChoices').forEach(n=>options.append(n));
 form.append(options);
 const submit=form.querySelector('button[type=submit]');
 submit.textContent=editing?'Enregistrer':'Ajouter au planning';
 const actions=form.querySelector('.actions');
 actions.classList.add('rs-plan-actions');
 const secondary=[...actions.querySelectorAll('button')].filter(b=>b!==submit);
 if(secondary.length){
  const menu=document.createElement('details');
  menu.className='rs-secondary-menu';
  menu.innerHTML='<summary aria-label="Autres actions du repas">⋯</summary><div></div>';
  secondary.forEach(b=>menu.querySelector('div').append(b));actions.append(menu);
 }
 form.prepend(actions);
 const warning=$('#duplicate');
 warning.className='rs-repeat-warning';actions.after(warning);
 const preview=()=>{
  const msg=recipeMemory.warning($('#mealrecipe').value,$('#rsMealDate').value,slot);
  warning.hidden=!msg;warning.textContent=msg;
 };
 const previousChange=$('#mealrecipe').onchange;
 $('#mealrecipe').onchange=e=>{
  previousChange?.(e);
  const chosen=recipe($('#mealrecipe').value);
  $('#rsMealPortions').value=chosen?.portions||4;
  const product=form.querySelector('#mealProductChoices');
  if(product)options.append(product);
  options.hidden=!!chosen?.freeMeal;preview();
 };
 $('#rsMealDate').onchange=()=>{
  const nextDate=$('#rsMealDate').value;
  if(!nextDate||nextDate===date)return;
  const selected=$('#mealrecipe').value,values={
   period:$('#rsMealSlot').value,portions:$('#rsMealPortions').value,cook:$('#mealcook').value,
   note:$('#mealnote').value,participants:[...form.querySelectorAll('[data-participant]:checked')].map(x=>x.dataset.participant),
   freeName:$('#mealfree').value,rules:structuredClone(form.bazarReplacements||{}),
   stores:[...form.querySelectorAll('[data-meal-store]')].map(x=>({index:x.dataset.mealStore,value:x.value}))
  };
  editMeal(nextDate,slot,selected);
  $('#rsMealSlot').value=values.period;$('#rsMealPortions').value=values.portions;$('#mealcook').value=values.cook;
  $('#mealnote').value=values.note;$('#mealfree').value=values.freeName;$('#mealform').bazarReplacements=values.rules;
  for(const saved of values.stores){
   const input=[...$('#mealform').querySelectorAll('[data-meal-store]')].find(x=>x.dataset.mealStore===saved.index);
   if(input){input.value=saved.value;input.dispatchEvent(new Event('change'));}
  }
  $('#mealform').querySelectorAll('[data-participant]').forEach(x=>x.checked=values.participants.includes(x.dataset.participant));
 };
 options.hidden=!!r?.freeMeal;
 preview();recipeSheetDialogClass('rs-plan');
};
let recipeLongAgoActive=false;
function recipeLongAgoSort(){const cards=$('#side #cards');if(!cards)return;if(!recipeLongAgoActive)return;[...cards.querySelectorAll(':scope>.card')].sort((a,b)=>recipeMemory.compare(a.dataset.drag,b.dataset.drag)).forEach(n=>cards.append(n));}
const recipeLongPrepareBefore=prepareSideToolbar;
prepareSideToolbar=function(){recipeLongPrepareBefore();const bar=$('#side .recipe-toolstrip');if(!bar)return;if(!$('#rsLongAgo')){const button=document.createElement('button');button.id='rsLongAgo';button.type='button';button.textContent='Ça fait longtemps !';button.title='Priorité aux recettes jamais prévues, puis aux plus anciennes';button.setAttribute('aria-pressed',String(recipeLongAgoActive));button.onclick=()=>{recipeLongAgoActive=!recipeLongAgoActive;catalog($('#side'));};sideCompactFrame(bar,button,'longAgo','Ça fait longtemps !');}recipeLongAgoSort();};
const recipeLongCatalogBefore=catalog;
catalog=function(el){recipeLongCatalogBefore(el);if(el?.id==='side'){prepareSideToolbar();recipeLongAgoSort();const search=el.querySelector('#search');if(search&&!search.rsMemoryBound){search.rsMemoryBound=true;search.addEventListener('input',recipeLongAgoSort);}}};
const recipeMemorySettingsBefore=$('#settings').onclick;
$('#settings').onclick=()=>{recipeMemorySettingsBefore();const button=document.createElement('button');button.type='button';button.textContent='Mémoire des repas · délai de répétition';button.onclick=()=>{modal('<h2>Mémoire des repas</h2><form id="rsMemorySettings"><div class="actions"><button type="submit">Enregistrer</button><button type="button" id="rsMemoryCancel">Annuler</button></div><label class="field">Signaler une répétition à moins de… jours<input id="rsRepeatDays" type="number" min="0" max="3650" required value="'+recipeMemory.days()+'"></label><p>30 jours par défaut. 0 désactive l’alerte. L’historique reste celui du calendrier, pas celui des plats réellement cuisinés.</p></form>');$('#rsMemoryCancel').onclick=()=>$('#dialog').close();$('#rsMemorySettings').onsubmit=e=>{e.preventDefault();const n=Number($('#rsRepeatDays').value);if(!Number.isInteger(n)||n<0||n>3650)return;data.recipeMemory={...data.recipeMemory,repeatDays:n};if(save())$('#dialog').close();};};$('#dialog').append(button);};
/* Appearance remains in the common visual session, including hidden-filter recovery. */
const recipeSheetCleanBefore=cleanVisualPreferences;
cleanVisualPreferences=function(raw){const out=recipeSheetCleanBefore(raw);if(raw?.recipeSheet){const p=raw.recipeSheet,q={};for(const [k,min,max]of [['width',280,1100],['height',0,1400],['alpha',0,100],['fontSize',12,24],['radius',0,35],['spacing',6,32],['photoHeight',100,400],['titleSize',18,36]])if(Number.isFinite(p[k]))q[k]=Math.max(min,Math.min(max,p[k]));for(const k of ['background','color'])if(/^#[0-9a-f]{6}$/i.test(p[k]||''))q[k]=p[k];for(const k of ['showHistory','showBooks'])if(typeof p[k]==='boolean')q[k]=p[k];if(['Segoe UI','Arial','Verdana','Tahoma','Georgia'].includes(p.fontFamily))q.fontFamily=p.fontFamily;out.recipeSheet=q;}return out;};
const recipeSheetCandidatesBefore=allVisualCandidates;
allVisualCandidates=function(){return [...recipeSheetCandidatesBefore(),{key:'recipe-sheet',el:$('#dialog'),label:'Fiche recette · dimensions et apparence',min:280,max:1100}];};
const recipeSheetSelectorBefore=visualSelector;
visualSelector=function(key){return key==='recipe-sheet'?'#dialog':recipeSheetSelectorBefore(key);};
const recipeSheetValuesBefore=visualValues;
visualValues=function(key){if(key!=='recipe-sheet')return recipeSheetValuesBefore(key);const p=recipeSheetStyle();return Object.fromEntries(['width','height','alpha','fontSize','radius','background','color','spacing'].map(k=>[k,p[k]]));};
const recipeSheetUpdateBefore=updateVisualProperty;
updateVisualProperty=function(name,value){if(visualEditSession?.key!=='recipe-sheet')return recipeSheetUpdateBefore(name,value);visualEditSession.draft.recipeSheet??={};visualEditSession.draft.recipeSheet[name]=['background','color'].includes(name)?value:Number(value);recipeSheetApply();};
const recipeSheetSelectBefore=selectVisualTarget;
selectVisualTarget=function(key){if(key==='recipe-sheet'&&visualEditSession){visualEditSession.key=key;if(data.recipes.length)openRecipe(data.recipes[0].id);}return recipeSheetSelectBefore(key);};
const recipeSheetResetBefore=resetVisualElement;
resetVisualElement=function(){if(visualEditSession?.key!=='recipe-sheet')return recipeSheetResetBefore();delete visualEditSession.draft.recipeSheet;recipeSheetApply();renderVisualEditor();};
const recipeSheetApplyBefore=applyVisualPreferences;
applyVisualPreferences=function(){recipeSheetApplyBefore();recipeSheetApply();recipeLongAgoSort();};
window.addEventListener('click',e=>{if(visualEditSession?.key==='recipe-sheet'&&e.target.closest('#dialog.rs-sheet')&&!e.target.closest('.close')){e.preventDefault();e.stopImmediatePropagation();}},true);

const recipeMemoryScheduleBefore=scheduleRecipe;
scheduleRecipe=function(date,slot,id,confirmed=false){const previous=data.plans[date]?.[slot]?.recipeId,message=recipeMemory.warning(id,date,slot);const result=recipeMemoryScheduleBefore(date,slot,id,confirmed);if(previous!==id&&data.plans[date]?.[slot]?.recipeId===id&&message)toast(message);return result;};

const recipeSheetEditorBefore=renderVisualEditor;
renderVisualEditor=function(){recipeSheetEditorBefore();if(visualEditSession?.key!=='recipe-sheet')return;const panel=$('#visualEditorPanel'),actions=panel.querySelector('.visual-editor-actions'),box=document.createElement('details'),p=recipeSheetStyle();box.open=true;box.id='rsAppearance';box.innerHTML='<summary>Photo, titres et sections de la fiche</summary><label class="visual-field">Police<select data-rs-appearance="fontFamily">'+['Segoe UI','Arial','Verdana','Tahoma','Georgia'].map(name=>'<option '+(name===p.fontFamily?'selected':'')+'>'+name+'</option>').join('')+'</select></label><label class="visual-field">Hauteur de la photo<input data-rs-appearance="photoHeight" type="number" min="100" max="400" value="'+p.photoHeight+'"></label><label class="visual-field">Taille du titre<input data-rs-appearance="titleSize" type="number" min="18" max="36" value="'+p.titleSize+'"></label><label><input data-rs-appearance="showHistory" type="checkbox" '+(p.showHistory?'checked':'')+'> Afficher la mémoire des repas</label><label><input data-rs-appearance="showBooks" type="checkbox" '+(p.showBooks?'checked':'')+'> Afficher les carnets</label>';actions.before(box);box.querySelectorAll('[data-rs-appearance]').forEach(input=>input.oninput=()=>{if(input.type==='number'&&!input.value)return;visualEditSession.draft.recipeSheet??={};visualEditSession.draft.recipeSheet[input.dataset.rsAppearance]=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;recipeSheetApply();});};
