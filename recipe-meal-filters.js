/* Recipe labels only: no link to scheduleSlot, plans or ingredient quantities. */
const recipeMealFilterNames=['Midi','Soir','Dessert'];
function isRecipeMealFilter(name){return recipeMealFilterNames.some(c=>recipeCategoryRules.norm(c)===recipeCategoryRules.norm(name));}
function recipeHasMealFilter(r,name){return (r?.categories||[]).some(c=>recipeCategoryRules.norm(c)===recipeCategoryRules.norm(name));}
const mealMatchesBefore=recipeCategoryRules.matches;
recipeCategoryRules.matches=function(d,r,c){return isRecipeMealFilter(c)?recipeHasMealFilter(r,c):mealMatchesBefore(d,r,c);};
const mealQuickBefore=quickFilterConfig;
quickFilterConfig=function(){const cfg=mealQuickBefore();if(page!=='Recettes')return cfg;for(const name of recipeMealFilterNames)if((data.categories.some(c=>recipeCategoryRules.norm(c)===recipeCategoryRules.norm(name))||data.recipes.some(r=>recipeHasMealFilter(r,name)))&&!cfg.items.some(i=>i.kind==='category'&&recipeCategoryRules.norm(i.value)===recipeCategoryRules.norm(name)))cfg.items.push({id:'meal:'+name,label:name,kind:'category',value:name,hidden:false,removed:false});return cfg;};
const mealChangeBefore=changeQuickFilters;
changeQuickFilters=function(mutator,redraw=false){if(page==='Recettes'&&visualEditSession){const cfg=quickFilterTools.clean(visualEditSession.draft.quickRecipeFilters,data.categories);for(const item of quickFilterConfig().items)if(!cfg.items.some(i=>i.id===item.id))cfg.items.push(item);visualEditSession.draft.quickRecipeFilters=cfg;}return mealChangeBefore(mutator,redraw);};
const mealEditBefore=addRecipeDialog;
addRecipeDialog=function(editId,...args){
 mealEditBefore(editId,...args);
 const fields=$('#recipeFields'),options=fields?.querySelector('.recipe-category-options');
 if(!options)return;
 const r=editId?recipe(editId):null;
 const box=document.createElement('fieldset');
 box.id='recipeMealFilters';
 box.innerHTML='<legend>Filtres de la recette</legend><details class="recipe-more-filters"><summary>Autres filtres</summary>'+
  '<div class="recipe-add-filter"><label for="newRecipeFilterName">Nouveau filtre</label>'+
  '<input id="newRecipeFilterName" maxlength="80" autocomplete="off"><button type="button" id="newRecipeFilterAdd">Ajouter</button></div>'+
  '<small id="newRecipeFilterStatus" role="status"></small></details>'+
  '<small>Facultatif. Ces filtres ne programment aucun repas.</small>';
 const more=box.querySelector('details');
 more.querySelector('.recipe-add-filter').before(options);
 fields.querySelector('.recipe-extras > summary').textContent='Photo et notes';
 fields.querySelector('#newRecipePortions').closest('label').after(box);

 function categoryInput(name,container){
  const key=recipeCategoryRules.norm(name);
  const existing=[...fields.querySelectorAll('[data-new-category]')].find(el=>recipeCategoryRules.norm(el.dataset.newCategory)===key);
  if(existing)return existing;
  const label=document.createElement('label'),input=document.createElement('input');
  input.type='checkbox';
  input.dataset.newCategory=name;
  label.append(input,document.createTextNode(' '+name));
  container.append(label);
  return input;
 }
 for(const name of recipeMealFilterNames){
  const input=categoryInput(name,options);
  input.checked=recipeHasMealFilter(r,name);
  more.before(input.closest('label'));
 }
 for(const name of r?.categories||[])categoryInput(name,options).checked=true;

 const field=box.querySelector('#newRecipeFilterName'),status=box.querySelector('#newRecipeFilterStatus');
 function addFilter(){
  const name=field.value.trim().replace(/\s+/gu,' '),key=recipeCategoryRules.norm(name);
  if(!key||['toutes','pause cuisine'].includes(key)){
   status.textContent='Choisis un autre nom de filtre.';
   field.focus();
   return;
  }
  const input=categoryInput(name,options);
  input.checked=true;
  field.value='';
  status.textContent=input.dataset.newCategory+' sélectionné.';
  input.focus();
 }
 box.querySelector('#newRecipeFilterAdd').onclick=addFilter;
 field.onkeydown=event=>{
  if(event.key!=='Enter'||event.isComposing)return;
  event.preventDefault();
  addFilter();
 };
};
const mealOpenBefore=openRecipe;
openRecipe=function(id){mealOpenBefore(id);const r=recipe(id),existing=$('#dialog [data-cat]')?.parentElement?.parentElement;let host=existing;if(!host){host=document.createElement('div');host.className='filters';$('#schedule')?.before(host);}for(const name of recipeMealFilterNames){if([...document.querySelectorAll('#dialog [data-cat]')].some(el=>recipeCategoryRules.norm(el.dataset.cat)===recipeCategoryRules.norm(name)))continue;const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.dataset.cat=name;input.checked=recipeHasMealFilter(r,name);label.append(input,document.createTextNode(' '+name));host?.append(label);input.onchange=()=>{const before=structuredClone(r.categories),exclusions=structuredClone(data.categoryExclusions);recipeCategoryRules.set(data,r,name,input.checked);if(!save()){r.categories=before;if(exclusions===undefined)delete data.categoryExclusions;else data.categoryExclusions=exclusions;input.checked=recipeHasMealFilter(r,name);return;}render();};}};
