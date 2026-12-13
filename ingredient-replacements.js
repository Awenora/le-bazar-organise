/* One correspondence editor, shared by recipe sheets and weekly shopping. */

const ingredientReplacements=window.BazarIngredientReplacements;

const storeBeforeIngredientReplacement=storeOf,familyBeforeIngredientReplacement=familyOf;

storeOf=function(item){return data.shops?.[item.key]||item.replacementStore||storeBeforeIngredientReplacement(item);};

familyOf=function(item){return data.productFamilies?.[item.key]||item.replacementFamily||familyBeforeIngredientReplacement(item);};

const shoppingBeforeReplacementStock=shoppingItems;

shoppingItems=function(){

 const inputs=shoppingBeforeReplacementStock().map(row=>{

  if(row.replacementTarget||row.replacementIssue||row.manual||row.orphan)return row;

  const texts=row.texts||[row.text],explicitIds=row.habitualProduct?(row.habitualProduct.stockIds||[]):(data.inventory?.items||[]).filter(item=>texts.some(text=>[item.key,...(item.links||[]),...(item.legacyKeys||[])].includes(stockTools.key(text)))).map(item=>item.id);

  return {...row,replacementStockIds:explicitIds};

 });

 const weekKey=datekey(page==='Courses'?coursesWeek():week);

 return ingredientReplacements.purchaseRows(data,window.BazarPurchaseStock?inputs:ingredientReplacements.stockRemainders(data,inputs,stockTools),weekKey,stockTools).filter(row=>!(row.stockRemainder===0&&!row.adjustment&&!row.buyManual)).map(row=>{

  if(row.adjustment?.unitExplicit&&!row.buyManual)return {...row,purchaseDisplay:{quantity:row.adjustment.quantity,unit:row.adjustment.unit,format:''}};if(row.replacementTarget||row.habitualProduct?.purchaseUnit||!row.purchaseDisplay||row.stockRemainder===undefined||row.adjustment||row.buyManual)return row;

  const product=row.habitualProduct,perPack=product?.purchasePack&&stockTools.quantityIn(product.purchasePack,row.unit),quantity=perPack?Math.ceil((row.purchase-1e-9)/perPack):row.purchaseDisplay.unit===row.unit?row.purchase:null;

  return {...row,purchaseDisplay:{...row.purchaseDisplay,quantity},conversionNeeded:quantity===null};

 });

};

function ingredientReplacementDialog(recipeId,text,back,preferredTarget,mealContext){
 const r=recipe(recipeId);if(!r||!r.ingredients.some(line=>line===text||window.BazarRecipeMeasures.ingredientParts(line).includes(text)))return;const key=stockTools.key(text),local=mealContext?.rules?.[key],found=ingredientReplacements.validRule(data,local)?{rule:local,scope:'meal'}:ingredientReplacements.find(data,recipeId,text,stockTools),existing=found.rule?.disabled?null:found.rule;
 const candidates=[...(data.shoppingCatalog||[]).filter(p=>window.BazarCatalogueFamille.selectable(p)||p.active!==false&&p.catalogueSection==='household').map(p=>({value:'catalog:'+p.id,target:{type:'catalog',id:p.id},product:p})),...(data.inventory?.items||[]).map(p=>({value:'stock:'+p.id,target:{type:'stock',id:p.id},product:p}))];
 modal('<h2>Choisir mon produit</h2><p>'+esc(r.name)+'<br>Besoin de la recette : <strong>'+esc(text)+'</strong></p><form id="ingredientReplacementForm"><div class="actions"><button type="button" id="replacementStock">Choisir dans le Stock</button><button type="button" id="replacementHome">Maison — rien à acheter</button><button type="button" id="replacementCreate">＋ Ajouter un produit</button></div><label class="field">Mon choix<input id="replacementProduct" placeholder="Rechercher dans le Catalogue"></label><div id="replacementPurchaseFields"><label class="field" id="replacementNew" hidden>Nom du produit<input id="replacementNewName"></label><label class="field">Marque (facultative)<input id="replacementBrand"></label><label class="field">Conditionnement<select id="replacementPackageKind"><option value="">Choisir…</option>'+['barquette','paquet','sachet','bouteille','boîte','pièce','salade entière'].map(k=>'<option>'+esc(k)+'</option>').join('')+'</select></label><label class="field">Format habituel<input id="replacementFormat" placeholder="500 g, 400 g, 1 salade…"></label><label class="field">Quantité pour ce repas ou cette recette (facultatif)<input id="replacementCount" type="number" min="0" step="any"></label><details id="replacementEquivalence"><summary>Confirmer une équivalence</summary><label class="field">Quantité de recette<input id="replacementFromQuantity" type="number" min="0" step="any"></label><label class="field">Unité de recette<input id="replacementFromUnit" placeholder="g, ml, pièce…"></label><label class="field">Quantité équivalente dans l’unité d’achat<input id="replacementToQuantity" type="number" min="0" step="any"></label></details><details class="replacement-routing"><summary>Magasin et rayon</summary><label class="field">Magasin<select id="replacementStore"><option value="">Choisir…</option>'+[...new Set(['Lidl','Intermarché','Autres',...(existing?.store?[existing.store]:[]),...candidates.map(candidate=>candidate.product.store).filter(Boolean)])].map(s=>'<option>'+esc(s)+'</option>').join('')+'</select></label><label class="field">Rayon<input id="replacementFamily" list="replacementFamilies"></label><datalist id="replacementFamilies"></datalist></details></div><label><input type="checkbox" id="replacementRemember"> Mémoriser ce choix pour les prochaines recettes</label><small>'+(mealContext?'Sans cette coche, le choix concerne uniquement ce repas.':'Sans cette coche, le choix concerne uniquement cette recette.')+'</small><p id="replacementError" role="alert"></p><div class="actions"><button type="submit" class="primary">Enregistrer</button><button type="button" id="replacementCancel">Annuler</button>'+(existing&&existing.kind!=='measurement'?'<button type="button" id="replacementDelete">Retirer cette association</button>':'')+'</div></form>');
 const initial=preferredTarget||existing?.target,official=initial?.type==='catalog'?familyShop.officialReference(data,initial.id):null;
 const selected=official?{type:'catalog',id:official.id}:initial;
 const input=$('#replacementProduct'),stockButton=$('#replacementStock');
 let value=preferredTarget?.type==='home'||existing?.kind==='home'?'home':selected?selected.type+':'+selected.id:'';
 let fromStock=false;
 input.value=value==='home'?'Maison — rien à acheter':candidates.find(c=>c.value===value)?.product.name||'';
$('#replacementRemember').checked=!!mealContext?.commonHabit||!!existing&&(found.scope==='habitual'||existing.habitual);if(mealContext?.commonHabit){$('#replacementRemember').closest('label').hidden=true;$('#replacementRemember').closest('label').nextElementSibling.hidden=true;}
 function families(){$('#replacementFamilies').innerHTML=[...new Set(storeCategories($('#replacementStore').value)||[])].map(f=>'<option value="'+esc(f)+'">').join('');}
 const ingredient=stockTools.parseIngredient(text);
 function select(){
  const c=candidates.find(c=>c.value===value),p=c?.product;
  const route=data.shoppingProductRoutes?.[value],same=!!existing?.target&&value===existing.target.type+':'+(official?.id||existing.target.id);
  const home=value==='home',isNew=value==='new',catalogue=c?.target.type==='catalog';
  const descriptor=p&&window.BazarCommercialCourses.describe(p);
  const kind=(catalogue?window.BazarCommercialCourses.purchaseUnit(descriptor):p?.unit)||p?.purchaseUnit||(same?existing.purchaseUnit:'')||'';
  const box=$('#replacementPurchaseFields');
  box.hidden=home;
  box.querySelectorAll('input,select').forEach(el=>{el.disabled=home;});
  $('#replacementNew').hidden=!isNew;
  $('#replacementNewName').required=isNew;
  $('#replacementBrand').value=p?.brand??(same?existing.purchaseBrand:undefined)??'';
  if(kind&&![...$('#replacementPackageKind').options].some(o=>o.value===kind))$('#replacementPackageKind').add(new Option(kind));
  $('#replacementPackageKind').value=kind;
  const pack=p?.purchasePack||(same?existing.purchasePack:null);
  $('#replacementFormat').value=(catalogue?descriptor?.pack:p?.purchaseFormat)||(same?existing.purchaseFormat:'')||(pack?pack.quantity+' '+pack.unit:'');
  $('#replacementCount').value=same&&existing.kind==='purchase-choice'?existing.purchaseCount??'':'';
  $('#replacementFromQuantity').value=same?existing.from?.quantity??'':'';
  $('#replacementFromUnit').value=(same?existing.from?.unit:'')||ingredient.unit||'';
  $('#replacementToQuantity').value=same?existing.to?.quantity??'':'';
  $('#replacementStore').value=p?.store||route?.store||(same?existing.store:'')||'';
  $('#replacementFamily').value=p?.family||route?.family||(same?existing.family:'')||'';
  for(const id of ['replacementBrand','replacementPackageKind','replacementFormat','replacementStore','replacementFamily']){
   const control=$('#'+id);control.disabled=home||catalogue&&!!control.value;
  }
  $('#ingredientReplacementForm .replacement-routing').open=isNew;
  families();
 }
 function choose(type,product){value=type+':'+product.id;input.value=product.name;select();}
 const model=window.BazarCatalogueFamille;
 catalogueProductInput(input,{
  search:query=>{
   if(!fromStock)return model.suggestions(data,query,8,{includeBrand:false});
   const key=model.key(query);if(!key)return [];
   return candidates.filter(c=>c.target.type==='stock'&&model.key(c.product.name).includes(key))
    .sort((a,b)=>a.product.name.localeCompare(b.product.name,'fr')).slice(0,8).map(c=>c.product);
  },
  choose:product=>choose(fromStock?'stock':'catalog',product)
 });
 input.addEventListener('input',()=>{if(value){value='';select();}});
 stockButton.onclick=()=>{
  fromStock=!fromStock;stockButton.textContent=fromStock?'Chercher dans le Catalogue':'Choisir dans le Stock';
  input.placeholder=fromStock?'Rechercher dans le Stock':'Rechercher dans le Catalogue';input.value='';value='';select();input.focus();
 };
 $('#replacementHome').onclick=()=>{value='home';input.value='Maison — rien à acheter';select();};
 $('#replacementCreate').onclick=()=>{value='new';input.value='';select();$('#replacementNewName').focus();};
 catalogueProductInput($('#replacementNewName'),{choose:product=>{choose('catalog',product);input.focus();}});
 $('#replacementStore').onchange=families;select();
 function finish(){if(!mealContext)render();if(back)back();else openRecipe(recipeId);}
 $('#replacementCancel').onclick=finish;
 const fields=['ingredientReplacements','shoppingCatalog','shoppingProductRoutes','shoppingRouting','shoppingLinePresentation','plans'];
 function snapshot(){return Object.fromEntries(fields.map(k=>[k,structuredClone(data[k])]));}function rollback(before){for(const k of fields){if(before[k]===undefined)delete data[k];else data[k]=before[k];}}
 $('#replacementDelete')?.addEventListener('click',()=>{if(!confirm('Retirer cette association ? L’ingrédient original est conservé.'))return;const before=snapshot();try{if(mealContext?.liveMeal){mealContext.liveMeal.ingredientReplacements??={};mealContext.liveMeal.ingredientReplacements[key]={disabled:true};}else if(!mealContext||mealContext.commonHabit)ingredientReplacements.remove(data,recipeId,text,found.scope,stockTools);if(!save())throw Error('Enregistrement impossible.');if(mealContext&&!mealContext.liveMeal)mealContext.onSave({disabled:true});finish();}catch(e){rollback(before);$('#replacementError').textContent=e.message;}});
 $('#ingredientReplacementForm').onsubmit=event=>{
  event.preventDefault();
  const before=snapshot();
  try{
   const habitual=$('#replacementRemember').checked;
   const candidate=candidates.find(c=>c.value===value),isNew=value==='new';
   const count=stockTools.amount($('#replacementCount').value);
   let rule;
   if(value==='home')rule={kind:'home',habitual,...(existing?.homeRecipe?{homeRecipe:existing.homeRecipe}:{})};
   else{
    if(!candidate&&!isNew)throw Error('Choisis un produit.');
    const kind=$('#replacementPackageKind').value,format=$('#replacementFormat').value.trim();
    const store=$('#replacementStore').value,family=$('#replacementFamily').value.trim();
    const p=isNew?{id:'purchase-product-'+toolId(),name:$('#replacementNewName').value.trim()}:candidate.product;
    if(!p.name)throw Error('Indique le nom du produit.');
    if(isNew&&(!store||!family||!kind))throw Error('Indique le magasin, le rayon et l’unité d’achat.');
    const target=isNew?{type:'catalog',id:p.id}:candidate.target;
    rule={kind:'association',target};
    if(target.type==='stock')Object.assign(rule,{purchaseUnit:kind,purchaseFormat:format,store,family});
    const fromQuantity=stockTools.amount($('#replacementFromQuantity').value),toQuantity=stockTools.amount($('#replacementToQuantity').value);
    if(fromQuantity!==null||toQuantity!==null){
     const fromUnit=$('#replacementFromUnit').value.trim();
     if(!(fromQuantity>0&&toQuantity>0&&fromUnit&&kind))throw Error('Renseigne les deux quantités positives et leurs unités pour confirmer l’équivalence.');
     rule.from={quantity:fromQuantity,unit:fromUnit};
     rule.to={quantity:toQuantity,unit:kind};
    }
    if(isNew){
     const pack=stockPacks.parseFormat(format);
     data.shoppingCatalog??=[];
     data.shoppingCatalog.push({...p,purchaseUnit:kind,purchaseFormat:format,store,family,
      brand:$('#replacementBrand').value.trim(),catalogueOrigin:'manuel',catalogueSection:'commercial',storeConfirmed:true,...(pack?{purchasePack:pack}:{})});
    }
   }
   const measurement=mealContext?local?.measurement:data.ingredientReplacements?.recipes?.[recipeId]?.[key]?.measurement;
   const localRule={...rule,...(rule.kind!=='home'&&count!==null?{kind:'purchase-choice',purchaseCount:count}:{}),...(measurement?{measurement}:{})};
   const hasLocalFields=localRule.kind!==rule.kind||!!measurement;
   if(habitual){const {homeRecipe,...sharedRule}=rule;ingredientReplacements.put(data,recipeId,text,'habitual',sharedRule,stockTools);}
   if(!mealContext&&(!habitual||hasLocalFields||!!rule.homeRecipe)){
    ingredientReplacements.put(data,recipeId,text,'recipe',localRule,stockTools);
   }else if(habitual&&found.scope==='recipe'){
    ingredientReplacements.remove(data,recipeId,text,'recipe',stockTools);
   }
   const mealRule=habitual&&!hasLocalFields&&!rule.homeRecipe?undefined:localRule;
   if(mealContext?.liveMeal){
    mealContext.liveMeal.ingredientReplacements??={};
    if(mealRule)mealContext.liveMeal.ingredientReplacements[key]=structuredClone(mealRule);
    else delete mealContext.liveMeal.ingredientReplacements[key];
   }
   familyShop.invalidateProductReadCache();
   if(!save())throw Error('Enregistrement impossible.');
   if(mealContext&&!mealContext.liveMeal)mealContext.onSave(mealRule);
   finish();
  }catch(error){rollback(before);$('#replacementError').textContent=error.message;}
 };
}

const recipeBeforeIngredientReplacement=openRecipe;

openRecipe=function(id){recipeBeforeIngredientReplacement(id);const r=recipe(id),list=$('#dialog [data-stock-recipe-ingredients]');if(!r||!list)return;list.querySelectorAll('li').forEach((li,i)=>{const text=r.ingredients[i];if(!text)return;const found=ingredientReplacements.find(data,id,text,stockTools),product=ingredientReplacements.effectiveProduct(data,found.rule?.target),button=document.createElement('button');button.type='button';button.className='ingredient-replacement-access';button.textContent=product?'Achat : '+product.name:'Choisir mon produit';button.setAttribute('aria-label','Produit à acheter pour '+text);button.onclick=()=>ingredientReplacementDialog(id,text);li.append(button);});};

const shoppingBeforeReplacementUI=shopping;

const legacyHabitualChoiceDialog=habitualChoiceDialog;

habitualChoiceDialog=function(item){const uses=[...new Map((item.uses||[]).map(u=>[JSON.stringify([u.recipeId,u.originalText||u.text]),u])).values()];if(!uses.length)return legacyHabitualChoiceDialog(item);if(uses.length===1)return ingredientReplacementDialog(uses[0].recipeId,uses[0].originalText||uses[0].text,()=>{$('#dialog').close();shopping();},item.habitualProduct?{type:'catalog',id:item.habitualProduct.id}:null);modal('<h2>Ingrédient à personnaliser</h2>'+uses.map((u,i)=>'<button type="button" data-replacement-use="'+i+'">'+esc(u.name)+' · '+esc(u.originalText||u.text)+'</button>').join(''));document.querySelectorAll('[data-replacement-use]').forEach(b=>b.onclick=()=>{const u=uses[+b.dataset.replacementUse];ingredientReplacementDialog(u.recipeId,u.originalText||u.text,()=>{$('#dialog').close();shopping();},item.habitualProduct?{type:'catalog',id:item.habitualProduct.id}:null);});};

shopping=function(){shoppingBeforeReplacementUI();const items=shoppingItems();document.querySelectorAll('[data-course-index]').forEach(row=>{const item=items[+row.dataset.courseIndex];if(!item)return;const details=row.querySelector('.courses-line-details');if(!details)return;const seen=new Set();for(const use of item.uses||[]){const text=use.originalText||use.text,key=JSON.stringify([use.recipeId,text]);if(seen.has(key))continue;seen.add(key);const button=document.createElement('button');button.type='button';button.className='ingredient-replacement-access';button.textContent='Produit pour '+use.name+' · '+text;button.onclick=()=>ingredientReplacementDialog(use.recipeId,text,()=>{$('#dialog').close();shopping();});details.append(button);}if(item.replacementTarget){row.querySelectorAll('.habitual-choice-link').forEach(el=>el.remove());if(item.stockAvailable>0){const note=document.createElement('small');note.textContent='Stock : '+needsTools.quantity(item,item.stockAvailable)+' · Complément : '+needsTools.quantity(item,item.stockRemainder);row.querySelector('.courses-product').append(note);}}if(item.replacementIssue||item.stockUncertain){const note=document.createElement('p');note.className='habitual-choice-warning';note.textContent=item.replacementIssue||'Stock à vérifier : quantité ou unité incertaine. Aucun besoin retiré.';details.prepend(note);}});};

/* Access commands use the existing command component preferences, including recovery. */

visualSiteRegistry.push({key:'ui:ingredientreplacement',selector:'.ingredient-replacement-access',label:'Commande Produit à acheter',min:32,max:700});

for(const key of ['ingredientReplacements','shoppingProductRoutes'])if(!courseUndoFields.includes(key))courseUndoFields.push(key);

coursesUndoBaseline=courseUndoState();

