/* Pause cuisine uses the shared recipe library and the existing free-meal planner. */
(function(){
 'use strict';
 function showPauseCuisine(root){
  if(root.id!=='side'||filter!==pauseCuisineFilter.value)return;
  const grid=root.querySelector('#cards');
  if(!grid)return;
  let command=root.querySelector('#pauseCuisineAdd');
  if(!command){
   command=document.createElement('button');
   command.id='pauseCuisineAdd';
   command.type='button';
   command.textContent='＋ Ajouter une fiche';
   command.onclick=()=>editPauseCuisine();
   grid.before(command);
  }
  const list=data.recipes.filter(r=>r.pauseCuisine&&!r.pauseCuisineArchived&&recipeCategoryRules.search(r,query));
  grid.innerHTML=list.length?cards(list):query?'<p>Aucune fiche pour cette recherche.</p>':'<p>Aucune fiche Pause cuisine.</p>';
  bindOpen(grid);
  bindRemovalControls();
  recipeLongAgoSort();
 }
 const previousCatalog=catalog;
 catalog=function(root){
  previousCatalog(root);
  if(root?.id!=='side'||filter!==pauseCuisineFilter.value)return;
  showPauseCuisine(root);
  const search=root.querySelector('#search'),searchBefore=search?.oninput;
  if(search)search.oninput=event=>{searchBefore?.call(search,event);showPauseCuisine(root);};
 };

 function editPauseCuisine(original){
  modal('<h2>'+(original?'Modifier la fiche':'Ajouter une fiche Pause cuisine')+'</h2>'+
   '<form id="pauseCuisineForm"><label class="field">Nom<input name="name" required maxlength="180" value="'+esc(original?.name||'')+'"></label>'+
   '<label class="field">'+(original?'Remplacer la photo':'Photo')+'<input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif" '+(original?'':'required')+'></label>'+
   '<p role="alert" id="pauseCuisineError"></p><div class="actions"><button type="submit" class="primary">Enregistrer</button>'+
   '<button type="button" id="pauseCuisineCancel">Annuler</button></div></form>');
  const form=$('#pauseCuisineForm'),dialog=$('#dialog'),error=$('#pauseCuisineError'),submit=form.querySelector('button[type="submit"]');
  $('#pauseCuisineCancel').onclick=()=>dialog.close();
  form.onsubmit=async event=>{
   event.preventDefault();
   const name=form.elements.name.value.trim().replace(/\s+/g,' '),file=form.elements.photo.files[0];
   if(!name)return;
   submit.disabled=true;
   try{
    const photo=file?await readFamilyPhoto(file,{maxSide:1000,square:false}):null;
    if(!form.isConnected||!dialog.open)return;
    const current=original&&recipe(original.id);
    if(original&&(!current||current.pauseCuisineArchived))throw Error('Cette fiche a été retirée.');
    const previous=data.recipes;
    let id=current?.id;
    if(current)data.recipes=previous.map(r=>r.id===id?{...r,name,...(photo?{photo}:{})}:r);
    else{
     data.recipes=[...previous];
     id=freeMealRecipe(name,true);
     recipe(id).photo=photo;
    }
    if(!save()){
     data.recipes=previous;
     throw Error('La fiche n’a pas pu être enregistrée.');
    }
    dialog.close();render();openRecipe(id);
   }catch(e){if(form.isConnected)error.textContent=e.message;}
   finally{submit.disabled=false;}
  };
 }
 const previousRecipeEdit=addRecipeDialog;
 addRecipeDialog=function(id,...args){
  const r=id&&recipe(id);
  if(!r?.pauseCuisine)return previousRecipeEdit(id,...args);
  if(!r.pauseCuisineArchived)editPauseCuisine(r);
 };
 const previousRecipeRemove=removeRecipeEntry;
 removeRecipeEntry=function(id){
  const r=recipe(id);
  if(!r?.pauseCuisine)return previousRecipeRemove(id);
  if(r.pauseCuisineArchived||!confirm('Supprimer la fiche « '+r.name+' » de Pause cuisine ? Les repas déjà prévus restent dans le calendrier et l’historique.'))return;
  const previousUndo=removalUndo,previousExpected=removalExpected;
  rememberRemoval();
  r.pauseCuisineArchived=true;
  if(!save()){
   delete r.pauseCuisineArchived;
   removalUndo=previousUndo;removalExpected=previousExpected;
   try{
    if(previousUndo)localStorage.setItem('bazar-organise-last-removal',JSON.stringify(previousUndo));
    else localStorage.removeItem('bazar-organise-last-removal');
   }catch{}
   return;
  }
  $('#dialog').close();render();showRemovalUndo();toast('Fiche retirée de Pause cuisine');
 };
})();
