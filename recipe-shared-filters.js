/* Shared recipe labels; panel-specific buttons; the search text has one owner: its input. */
function recipeCategoriesReference(){const out=[];for(const value of [...data.categories,...data.recipes.flatMap(r=>r.categories||[])])if(typeof value==='string'&&value.trim()&&!out.some(c=>recipeCategoryRules.norm(c)===recipeCategoryRules.norm(value)))out.push(value);return out;}
function recipeFilterChoices(){const names=recipeCategoriesReference();for(const name of recipeMealFilterNames)if(!names.some(c=>recipeCategoryRules.norm(c)===recipeCategoryRules.norm(name)))names.push(name);return names;}
function recipeQuickNamespace(){return page==='À table !'?'sideQuickRecipeFilters':'quickRecipeFilters';}
function recipeCategoryFilterConfig(value){const cfg=quickFilterTools.clean(value,recipeCategoriesReference());for(const item of cfg.items)if(item.kind==='keyword'){item.kind='category';item.value=recipeFilterChoices().find(c=>recipeCategoryRules.norm(c)===recipeCategoryRules.norm(item.value)||recipeCategoryRules.norm(c)===recipeCategoryRules.norm(item.label))||item.value;}return cfg;}
const pauseCuisineFilter={id:'pause-cuisine',label:'Pause cuisine',kind:'category',value:'@pause-cuisine',hidden:false,removed:false};
function sideRecipeFilterConfig(value){
 const cfg=recipeCategoryFilterConfig(value);
 if(!cfg.items.some(item=>item.id===pauseCuisineFilter.id))cfg.items.push({...pauseCuisineFilter});
 return cfg;
}
quickFilterConfig=function(){
 const prefs=quickFilterPreferences(),side=page==='À table !';
 const raw=side?(prefs.sideQuickRecipeFilters||prefs.quickRecipeFilters):prefs.quickRecipeFilters;
 const cfg=quickFilterTools.effective(recipeCategoryFilterConfig(raw),recipeCategoriesReference(),quickFilterMode());
 if(side)cfg.items=sideRecipeFilterConfig(raw).items;
 return cfg;
};
changeQuickFilters=function(mutator,redraw=false){
 if(!visualEditSession)return;
 const prefs=visualEditSession.draft,key=recipeQuickNamespace(),side=key==='sideQuickRecipeFilters';
 const clean=side?sideRecipeFilterConfig:recipeCategoryFilterConfig;
 const cfg=clean(prefs[key]||(side?prefs.quickRecipeFilters:undefined));
 mutator(cfg);prefs[key]=clean(cfg);applyVisualPreferences();if(redraw)renderVisualEditor();
};
function reorderSideRecipeFilter(source,target,after){
 const reorder=({items})=>{
  const moving=items.find(item=>item.id===source),destination=items.find(item=>item.id===target);
  if(!moving||!destination||moving===destination)return;
  items.splice(items.indexOf(moving),1);
  items.splice(items.indexOf(destination)+(after?1:0),0,moving);
 };
 if(visualEditSession){changeQuickFilters(reorder,true);return;}
 const previous=data.visualPreferences,cfg=sideRecipeFilterConfig(previous?.sideQuickRecipeFilters||previous?.quickRecipeFilters);
 reorder(cfg);data.visualPreferences={...previous,sideQuickRecipeFilters:cfg};
 if(!save())data.visualPreferences=previous;
 applyVisualPreferences();
}
function bindSideRecipeFilterOrder(tabs){
 if(tabs.dataset.filterOrderBound)return;
 tabs.dataset.filterOrderBound='true';
 let moving=null;
 const button=event=>event.target.closest('button[data-quick-filter-id]');
 tabs.addEventListener('dragstart',event=>{
  const source=button(event);
  if(!source?.draggable||!event.dataTransfer)return;
  moving=source.dataset.quickFilterId;
  event.dataTransfer.effectAllowed='move';
  event.dataTransfer.setData('application/x-bazar-recipe-filter',moving);
  event.stopPropagation();
 });
 tabs.addEventListener('dragover',event=>{
  if(!moving||!button(event))return;
  event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect='move';
 });
 tabs.addEventListener('drop',event=>{
  const target=button(event),source=moving;
  if(!source||!target)return;
  event.preventDefault();event.stopPropagation();moving=null;
  const rect=target.getBoundingClientRect();
  reorderSideRecipeFilter(source,target.dataset.quickFilterId,event.clientX>rect.left+rect.width/2);
 });
 tabs.addEventListener('dragend',()=>{moving=null;});
 tabs.addEventListener('keydown',event=>{
  const source=button(event);
  if(!source?.draggable||!event.altKey||!['ArrowLeft','ArrowRight'].includes(event.key))return;
  event.preventDefault();event.stopPropagation();
  const after=event.key==='ArrowRight',target=after?source.nextElementSibling:source.previousElementSibling;
  if(!target?.dataset.quickFilterId)return;
  const id=source.dataset.quickFilterId;
  reorderSideRecipeFilter(id,target.dataset.quickFilterId,after);
  tabs.querySelector('[data-quick-filter-id="'+CSS.escape(id)+'"]')?.focus();
 });
}
saveSideQuickFilter=function(label,kind,value){const category=recipeFilterChoices().find(c=>recipeCategoryRules.norm(c)===recipeCategoryRules.norm(value));if(!category)return false;const previous=data.visualPreferences,prefs=visualEditSession?.draft||data.visualPreferences||{},next=structuredClone(prefs),cfg=recipeCategoryFilterConfig(next.sideQuickRecipeFilters||next.quickRecipeFilters),existing=cfg.items.find(i=>i.kind==='category'&&recipeCategoryRules.norm(i.value)===recipeCategoryRules.norm(category));if(existing)Object.assign(existing,{label:String(label||category).trim().slice(0,80),hidden:false,removed:false});else cfg.items.push({id:'category-custom:'+toolId(),label:String(label||category).trim().slice(0,80),kind:'category',value:category,hidden:false,removed:false});next.sideQuickRecipeFilters=cfg;if(visualEditSession)visualEditSession.draft=cleanVisualPreferences(next);else{data.visualPreferences=cleanVisualPreferences(next);if(!save()){if(previous===undefined)delete data.visualPreferences;else data.visualPreferences=previous;return false;}}applyVisualPreferences();return true;};
addSideQuickFilterDialog=function(){const choices=recipeFilterChoices();modal('<h2>Ajouter un filtre rapide</h2><form id="sideQuickAddForm"><label class="field">Catégorie<select id="sideQuickCategory">'+choices.map((c,i)=>'<option value="'+i+'">'+esc(c)+'</option>').join('')+'</select></label><label class="field">Nom du bouton (facultatif)<input id="sideQuickLabel" maxlength="80"></label><p id="sideQuickError" role="alert"></p><button class="primary">Enregistrer le filtre</button><button type="button" id="sideQuickCancel">Annuler</button></form>');$('#sideQuickCancel').onclick=()=>$('#dialog').close();$('#sideQuickAddForm').onsubmit=e=>{e.preventDefault();const c=choices[Number($('#sideQuickCategory').value)];if(saveSideQuickFilter($('#sideQuickLabel').value,'category',c))$('#dialog').close();else $('#sideQuickError').textContent='Filtre non enregistré. Réessaie après vérification du stockage.';};};
const sharedFilterRenderBefore=renderVisualEditor;
renderVisualEditor=function(){sharedFilterRenderBefore();if(visualEditSession?.key!==quickFilterKey)return;const box=$('#quickFilterControls');if(!box)return;const source=box.querySelector('#quickFilterNewSource'),choices=recipeFilterChoices();source.innerHTML=choices.map((c,i)=>'<option value="'+i+'">'+esc(c)+'</option>').join('');source.closest('label').firstChild.textContent='Catégorie';box.querySelector('#quickFilterNewKeyword')?.closest('label')?.remove();box.querySelector('#quickFilterAdd').onclick=()=>{const category=choices[Number(source.value)],label=box.querySelector('#quickFilterNewLabel').value.trim()||category;changeQuickFilters(cfg=>{const item=cfg.items.find(i=>i.kind==='category'&&recipeCategoryRules.norm(i.value)===recipeCategoryRules.norm(category));if(item)Object.assign(item,{label,hidden:false,removed:false});else cfg.items.push({id:'category-custom:'+toolId(),label,kind:'category',value:category,hidden:false,removed:false});},true);};};
// Keep the existing menu actions; expose the same reference list on either panel.
const sharedCategoriesDropdownBefore=recipeCategoriesDropdown;
recipeCategoriesDropdown=function(button,root){sharedCategoriesDropdownBefore(button,root);const menu=document.querySelector('.bazar-action-menu');if(!menu)return;for(const category of recipeCategoriesReference().filter(c=>!data.categories.includes(c))){const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=(filter===category?'✓ ':'')+category;b.onclick=()=>{closeActions();filter=category;quickFilterActive=null;catalog(root);};menu.prepend(b);}};
// A successful recipe edit registers its assigned labels, without changing other recipes.
const sharedRecipeEditBefore=addRecipeDialog;
addRecipeDialog=function(...args){sharedRecipeEditBefore(...args);const form=$('#newRecipeForm'),submit=form?.onsubmit,r=args[0]?recipe(args[0]):null,knownIds=new Set(data.recipes.map(r=>r.id));if(!submit)return;const fields=$('#recipeFields'),options=fields?.querySelector('.recipe-category-options');for(const category of recipeCategoriesReference()){let input=[...fields.querySelectorAll('[data-new-category]')].find(el=>recipeCategoryRules.norm(el.dataset.newCategory)===recipeCategoryRules.norm(category));if(!input){const label=document.createElement('label');input=document.createElement('input');input.type='checkbox';input.dataset.newCategory=category;label.append(input,document.createTextNode(' '+category));options?.append(label);}else if(input.hidden){input.hidden=false;const label=document.createElement('label');label.append(input,document.createTextNode(' '+category));options?.append(label);}input.checked=!!r&&recipeCategoryRules.matches(data,r,category);}const initial=new Map([...fields.querySelectorAll('[data-new-category]')].map(el=>[el.dataset.newCategory,el.checked]));form.onsubmit=e=>{const values=[...fields.querySelectorAll('[data-new-category]')].map(el=>({category:el.dataset.newCategory,checked:el.checked})),source=$('#newRecipeSource').value.trim();submit.call(form,e);if(!form.isConnected){const target=(source&&data.recipes.find(x=>sourceKey(x.source)===sourceKey(source)))||r||data.recipes.find(x=>!knownIds.has(x.id));let changed=false;if(target)for(const value of values)if(value.checked!==initial.get(value.category)){recipeCategoryRules.set(data,target,value.category,value.checked);changed=true;}const names=recipeCategoriesReference();if(JSON.stringify(names)!==JSON.stringify(data.categories)){data.categories=names;changed=true;}if(changed)save();}};};
syncRecipeFilterCategories=function(before){const after=recipeCategoriesReference(),removed=before.filter(c=>!after.includes(c)),added=after.filter(c=>!before.includes(c)),prefs=data.visualPreferences||{},current=recipeQuickNamespace();for(const key of ['quickRecipeFilters','sideQuickRecipeFilters']){if(!prefs[key]&&key!==current)continue;const cfg=recipeCategoryFilterConfig(prefs[key]||(key==='sideQuickRecipeFilters'?prefs.quickRecipeFilters:undefined));if(removed.length===1&&added.length===1)for(const item of cfg.items)if(item.kind==='category'&&recipeCategoryRules.norm(item.value)===recipeCategoryRules.norm(removed[0])){item.value=added[0];if(recipeCategoryRules.norm(item.label)===recipeCategoryRules.norm(removed[0]))item.label=added[0];}cfg.items=cfg.items.filter(i=>i.kind!=='category'||!removed.some(c=>recipeCategoryRules.norm(c)===recipeCategoryRules.norm(i.value)));if(key===current)for(const name of added)if(!cfg.items.some(i=>i.kind==='category'&&recipeCategoryRules.norm(i.value)===recipeCategoryRules.norm(name)))cfg.items.push({id:'category-custom:'+toolId(),label:name,kind:'category',value:name,hidden:false,removed:false});prefs[key]=cfg;}data.visualPreferences=prefs;return save();};
const sharedCategoryCommandBefore=categoryCommandDialog;
categoryCommandDialog=function(kind){const before=recipeCategoriesReference();sharedCategoryCommandBefore(kind);const form=$('#compactCategoryCommand'),submit=form?.onsubmit;if(!submit)return;const select=form.querySelector('#compactCategoryChoice');if(select)select.innerHTML=recipeCategoriesReference().map(c=>'<option>'+esc(c)+'</option>').join('');form.onsubmit=e=>{const chosen=select?.value,original=[...data.categories],temporary=chosen&&!data.categories.includes(chosen);if(temporary)data.categories.push(chosen);const synchronize=syncRecipeFilterCategories;syncRecipeFilterCategories=()=>true;try{submit.call(form,e);}finally{syncRecipeFilterCategories=synchronize;}if(temporary&&(kind==='recipes'||form.isConnected&&$('#dialog').open))data.categories=original;if(JSON.stringify(before)!==JSON.stringify(recipeCategoriesReference())){synchronize(before);applyVisualPreferences();}};};
reconcileRecipeEmptyState=function(){const root=page==='Recettes'?$('#catalog'):page==='À table !'?$('#side'):null,grid=root?.querySelector('#cards');if(!grid)return;const hasResults=!!grid.querySelector('article.card');for(const p of document.querySelectorAll('#main p')){if(p.textContent.trim()!=='Aucune recette pour cette recherche.')continue;if(hasResults||!grid.contains(p))p.remove();else{p.classList.add('recipe-results-empty');p.setAttribute('role','status');}}};
const sharedResultsBefore=catalog;
catalog=function(root){sharedResultsBefore(root);if(root?.id!=='side')return;reconcileRecipeEmptyState();const search=root.querySelector('#search'),before=search?.oninput;if(search)search.oninput=e=>{before?.call(search,e);reconcileRecipeEmptyState();};};
