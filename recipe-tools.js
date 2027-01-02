/* Fiche vérifiée sur Jow avec le sélecteur de six couverts. Pas de connexion au compte Jow. */
const JOW_RECIPE={id:'jow-poelee-porc-courgettes',name:'Poêlée de porc haché & courgettes',photo:'https://static.jow.fr/880x880/recipes/MNbhH0i8O0qXvQ.png',categories:['Plats'],portions:6,ingredients:['600 g de chair à saucisse','420 g de riz','900 g de courgettes','3 gousses d’ail','6 c. à soupe de sauce soja sucrée','6 c. à soupe d’huile d’olive'],steps:['Cuire le riz dans une casserole d’eau salée, puis l’égoutter.','Faire revenir la chair à saucisse avec un peu d’huile pendant 5 à 7 minutes, en détachant les morceaux.','Laver les courgettes et les couper en fines demi-rondelles.','Réserver la viande grillée. Dans la même poêle, faire revenir l’ail râpé et les courgettes pendant 8 à 10 minutes.','Remettre la viande, ajouter la sauce soja et mélanger. Servir avec le riz.'],notes:'Adaptation résumée de la fiche Jow. Quantités vérifiées pour six personnes. Ajuster l’assaisonnement selon vos goûts.',source:'https://jow.fr/recipes/poelee-de-porc-hache-et-courgettes-8tnjjcwzkts16cux0tor?coversCount=6',favorites:[]};
const RECIPE_PLACEHOLDER='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#eee1ca"/><circle cx="300" cy="200" r="110" fill="#fff8ec" stroke="#b99a74" stroke-width="5"/><circle cx="300" cy="200" r="82" fill="none" stroke="#d4bda0" stroke-width="3"/></svg>');
function sourceKey(value){try{let u=new URL(value);if(!['http:','https:'].includes(u.protocol))return '';return u.origin+u.pathname.replace(/^\/fr\/recipes\//,'/recipes/').replace(/\/$/,'')}catch{return ''}}
function installJowRecipe(){if(data.removedRecipeIds?.includes(JOW_RECIPE.id))return;if(!data.recipes.some(r=>r.id===JOW_RECIPE.id||sourceKey(r.source)===sourceKey(JOW_RECIPE.source))){let added=structuredClone(JOW_RECIPE);added.categories=added.categories.filter(c=>data.categories.includes(c));data.recipes.push(added);save()}}
function attachToNotebook(r,id){if(!id)return;if(people.some(p=>p[0]===id)){if(!r.favorites.includes(id))r.favorites.push(id)}else if(familyBooks.some(b=>b.id===id)){r.books??=[];if(!r.books.includes(id))r.books.push(id)}}
function setupRecipePhoto(form){
 const field=form.querySelector('#newRecipePhoto'),picker=form.querySelector('#recipePhotoFile');
 const button=form.querySelector('#recipePhotoImport'),preview=form.querySelector('#recipePhotoPreview');
 const status=form.querySelector('#recipePhotoStatus'),submit=form.elements.namedItem('saveRecipe');
 const dialog=form.closest('dialog');
 const active=()=>form.isConnected&&dialog.open;
 function updatePreview(){
  const url=field.value.trim();
  if(!sourceKey(url)){preview.hidden=true;preview.removeAttribute('src');return;}
  if(preview.getAttribute('src')===url&&!preview.hidden)return;
  preview.hidden=true;
  preview.src=url;
 }
 preview.onload=()=>{preview.hidden=preview.getAttribute('src')!==field.value.trim();};
 preview.onerror=()=>{preview.hidden=true;};
 let previewTimer;
 field.addEventListener('input',()=>{
  clearTimeout(previewTimer);
  previewTimer=setTimeout(()=>{if(active())updatePreview();},250);
 });
 field.addEventListener('change',updatePreview);
 button.onclick=()=>picker.click();
 picker.onchange=async()=>{
  const file=picker.files[0];
  picker.value='';
  if(!file||button.disabled)return;
  const backend=window.BazarCloud?.backend;
  if(!backend?.uploadRecipePhoto){status.textContent='Connecte-toi au Bazar familial pour importer une image.';return;}
  const previous=field.value;
  button.disabled=submit.disabled=true;
  status.textContent='Optimisation de l’image…';
  try{
   const blob=await readFamilyPhoto(file,{maxSide:1200,square:false,asBlob:true});
   if(!active()||field.value!==previous)return;
   status.textContent='Envoi de l’image…';
   const url=await backend.uploadRecipePhoto(blob);
   if(!active()||field.value!==previous)return;
   field.value=url;
   updatePreview();
   status.textContent='Image importée.';
  }catch(error){if(active())status.textContent=error.message||'L’image n’a pas pu être importée.';}
  finally{
   if(active()){
    button.disabled=submit.disabled=false;
    if(field.value!==previous&&status.textContent.endsWith('…'))status.textContent='';
   }
  }
 };
 form.querySelector('.recipe-extras').addEventListener('toggle',event=>{if(event.target.open)updatePreview();});
 return updatePreview;
}

function addRecipeDialog(editId,targetNotebook){let target=notebookEntries().find(n=>n.id===targetNotebook);let original=editId?recipe(editId):null;modal('<div class="recipe-save-top"><h2>'+(original?'Modifier la recette':'Ajouter une recette')+'</h2><button class="primary" type="submit" name="saveRecipe" form="newRecipeForm">Enregistrer</button></div>'+(target?'<p class="recipe-destination">Destination : '+esc(target.name)+'</p>':'')+'<form id="newRecipeForm"><details class="recipe-source-import"><summary>Importer depuis un lien</summary><label class="field">Lien de la recette<input id="newRecipeSource" type="url" placeholder="https://…" value="'+esc(original?.source||'')+'"></label><button type="button" id="prefillRecipe">Récupérer toutes les infos</button><p id="recipeImportStatus" class="muted" role="status"></p></details><div id="recipeFields"><div class="recipe-writing-meta"><label class="field">Nom du plat<input id="newRecipeName" required maxlength="180" value="'+esc(original?.name||'')+'"></label><label class="field">Nombre de personnes<input id="newRecipePortions" type="number" min="1" max="100" required value="'+(original?.portions||4)+'"></label></div><div class="recipe-writing-layout"><div class="field recipe-writing-field"><label id="newRecipeIngredientsLabel">Ingrédients</label><div class="recipe-writing-toolbar" role="group" aria-label="Mise en forme des ingrédients"><button type="button" data-recipe-field="ingredients" data-recipe-format="text" title="Revenir à une ligne d’ingrédient">Texte</button><button type="button" data-recipe-field="ingredients" data-recipe-format="heading">Sous-titre</button></div><div class="recipe-writing-box"><div id="newRecipeIngredients" class="recipe-writing-input" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="newRecipeIngredientsLabel" aria-required="true"></div><button class="recipe-writing-resize" type="button" aria-label="Redimensionner les ingrédients" title="Glisser ou utiliser les flèches haut et bas"></button></div></div><div class="field recipe-writing-field"><label id="newRecipeStepsLabel">Préparation</label><div class="recipe-writing-toolbar" role="group" aria-label="Mise en forme de la préparation"><button type="button" data-recipe-format="text" title="Texte simple">Texte</button><button type="button" data-recipe-format="number" title="Liste numérotée" aria-label="Liste numérotée">1. Liste</button><button type="button" data-recipe-format="bullet" title="Liste à puces" aria-label="Liste à puces">• Liste</button><button type="button" data-recipe-format="heading">Sous-titre</button><button type="button" data-recipe-format="bold" title="Gras" aria-label="Gras"><strong>G</strong></button><button type="button" data-recipe-format="italic" title="Italique" aria-label="Italique"><em>I</em></button><button type="button" data-recipe-format="underline" title="Souligner" aria-label="Souligner"><u>S</u></button></div><div class="recipe-writing-box"><div id="newRecipeSteps" class="recipe-writing-input" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="newRecipeStepsLabel" aria-required="true"></div><button class="recipe-writing-resize" type="button" aria-label="Redimensionner la préparation" title="Glisser ou utiliser les flèches haut et bas"></button></div></div></div><details class="recipe-extras"><summary>Photo, catégories et notes</summary><div class="recipe-photo-input"><label class="field">Adresse de la photo, facultative<input id="newRecipePhoto" type="url" placeholder="https://…" value="'+esc(original?.photo?.startsWith('http')?original.photo:'')+'"></label><button type="button" id="recipePhotoImport">Importer une image</button><input id="recipePhotoFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif" hidden></div><p id="recipePhotoStatus" class="muted" role="status"></p><img id="recipePhotoPreview" alt="Aperçu de la photo de la recette" referrerpolicy="no-referrer" hidden><div class="recipe-category-options">'+data.categories.map(c=>'<label><input type="checkbox" data-new-category="'+esc(c)+'" '+(original?.categories.includes(c)?'checked':'')+'> '+esc(c)+'</label>').join('')+'</div><label class="field">Notes<textarea id="newRecipeNotes" rows="2">'+esc(original?.notes||'')+'</textarea></label></details><label class="recipe-carnet"><input id="newRecipeCarnet" type="checkbox" '+((original?original.favorites.includes(data.profile):!target||target.id===data.profile)?'checked':'')+' '+(!data.profile?'disabled':'')+'> Ajouter à mon carnet'+(data.profile?' · '+esc(displayName(data.profile)):' — choisir un profil pour activer')+'</label></div></form>');
const dialog=$('#dialog'),form=$('#newRecipeForm');
dialog.querySelector('.recipe-save-top').append(dialog.querySelector('.close'));
dialog.scrollTop=0;
const updatePhotoPreview=setupRecipePhoto(form);
const writing=BazarRecipeWriting.bind(form);
writing.load(original);
const linkIngredients=catalogueIngredientInput($('#newRecipeIngredients'));
$('#prefillRecipe').onclick=async()=>{let value=$('#newRecipeSource').value.trim(),status=$('#recipeImportStatus'),button=$('#prefillRecipe');if(!sourceKey(value)){status.textContent='Colle un lien de recette valide.';return}button.disabled=true;status.textContent='Récupération de la photo, des ingrédients et des étapes…';try{let result;if(window.BazarCloud?.importRecipeByLink)result=await window.BazarCloud.importRecipeByLink(value);else{let response=await fetch('/api/import-jow?url='+encodeURIComponent(value));result=await response.json();if(!response.ok)throw Error(result.error||'Cette recette ne peut pas être importée.');}let r=result.recipe;$('#newRecipeName').value=r.name;$('#newRecipePortions').value=r.portions;writing.load(r);$('#newRecipePhoto').value=r.photo||'';updatePhotoPreview();$('#newRecipeNotes').value=original?.notes||r.notes||'';$('#newRecipeSource').value=r.source;status.textContent='Recette récupérée pour '+r.portions+' personne(s). Tu peux l’enregistrer sans rien recopier.'}catch(e){status.textContent=e.message}finally{button.disabled=false}};
$('#newRecipeSource').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(!$('#prefillRecipe').disabled)$('#prefillRecipe').onclick()}};
$('#newRecipeSource').addEventListener('invalid',()=>{form.querySelector('.recipe-source-import').open=true;});
$('#newRecipeForm').onsubmit=e=>{e.preventDefault();if($('#recipePhotoImport').disabled)return;const source=$('#newRecipeSource').value.trim(),photo=$('#newRecipePhoto').value.trim(),name=$('#newRecipeName').value.trim(),portions=Number($('#newRecipePortions').value),{ingredients,ingredientHeadings}=BazarRecipeWriting.readIngredients(writing.ingredients(),original?.ingredients),preparation=writing.steps(),steps=preparation===original?.steps.join('\n')?original.steps:preparation.trim().split(/\r?\n/);if(!name||!ingredients.length||!preparation.trim()||!Number.isInteger(portions)||portions<1||portions>100)return toast('Complète le nom, les personnes, les ingrédients et les étapes.');if((source&&!sourceKey(source))||(photo&&!sourceKey(photo)))return toast('Utilise une adresse http ou https valide.');const duplicate=source&&data.recipes.find(r=>r.id!==editId&&sourceKey(r.source)===sourceKey(source));if(duplicate){linkIngredients(duplicate.id,ingredients,duplicate.ingredients);if(data.profile&&$('#newRecipeCarnet').checked&&!duplicate.favorites.includes(data.profile))duplicate.favorites.push(data.profile);let cats=[...document.querySelectorAll('[data-new-category]:checked')].map(b=>b.dataset.newCategory);Object.assign(duplicate,{name,portions,ingredients,ingredientHeadings,steps,source,photo:photo||duplicate.photo||RECIPE_PLACEHOLDER,notes:duplicate.notes||$('#newRecipeNotes').value.trim(),categories:cats.length?cats:duplicate.categories});attachToNotebook(duplicate,target?.id);save();$('#dialog').close();query='';filter='Toutes';render();openRecipe(duplicate.id);toast('Recette actualisée sans doublon.');return}let favorites=original?[...original.favorites]:[];if(data.profile){favorites=favorites.filter(p=>p!==data.profile);if($('#newRecipeCarnet').checked)favorites.push(data.profile)}const added={id:original?.id||'recipe-'+toolId(),name,portions,ingredients,ingredientHeadings,steps,source,photo:photo||original?.photo||RECIPE_PLACEHOLDER,categories:[...document.querySelectorAll('[data-new-category]:checked')].map(b=>b.dataset.newCategory),notes:$('#newRecipeNotes').value.trim(),favorites};linkIngredients(added.id,ingredients,original?.ingredients);if(original)Object.assign(original,added);else data.recipes.push(added);attachToNotebook(original||added,target?.id);save();$('#dialog').close();query='';filter='Toutes';render();openRecipe(added.id);toast('Recette enregistrée')};
}
