/* The existing catalogue dialog remains the entry point. */
(function(){
'use strict';
window.catalogueProductInput=function(input,{inline=false,showOnFocus=false,anchor=()=>input.getBoundingClientRect(),query=()=>input.value,search=value=>model.suggestions(data,value),choose=product=>{input.value=product.name;}}={}){
 const list=document.createElement('div');
 list.className=inline?'catalogue-suggestions catalogue-suggestions-inline':'catalogue-suggestions';list.id='catalogue-suggestions-'+input.id+'-'+crypto.randomUUID();
 list.hidden=true;list.setAttribute('role','listbox');
 input.after(list);input.autocomplete='off';
 if(input.tagName==='INPUT')input.setAttribute('role','combobox');
 input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',list.id);
 input.setAttribute('aria-expanded','false');
 let items=[],highlight=-1,selected=null;
 function close(){
  list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
 }
 function pick(index){
  const product=items[index];if(!product)return;
  choose(product);close();selected={id:product.id,value:input.value};
 }
 function position(){
  if(inline||list.hidden)return;
  const rect=anchor(),viewport=window.visualViewport;
  const bottom=viewport?viewport.offsetTop+viewport.height:window.innerHeight;
  const below=bottom-rect.bottom,above=rect.top-(viewport?.offsetTop||0),up=below<160&&above>below;
  Object.assign(list.style,{left:rect.left+'px',width:rect.width+'px',
   top:up?'auto':rect.bottom+'px',bottom:up?(window.innerHeight-rect.top)+'px':'auto',maxHeight:Math.max(72,Math.min(224,up?above:below)-6)+'px'});
 }
 function draw(){
  if(input.readOnly||input.disabled||visualEditSession){close();return;}
  items=search(query());highlight=-1;
  const counts=new Map();for(const product of items)counts.set(model.key(product.name),(counts.get(model.key(product.name))||0)+1);
  list.replaceChildren(...items.map((p,i)=>{
   const option=document.createElement('div');option.id=list.id+'-'+i;option.dataset.index=i;
   option.setAttribute('role','option');option.setAttribute('aria-selected','false');
   option.textContent=p.name;
   if(counts.get(model.key(p.name))>1){
    const details=document.createElement('small');details.textContent=[p.store,p.brand,p.purchaseFormat].filter(Boolean).join(' · ');option.append(details);
   }
   return option;
  }));
  if(!items.length){close();return;}
  list.hidden=false;input.setAttribute('aria-expanded','true');input.removeAttribute('aria-activedescendant');position();
 }
 input.addEventListener('input',event=>{selected=null;if(!event.isComposing)draw();});
 input.addEventListener('compositionend',draw);input.addEventListener('blur',close);
 if(showOnFocus){
  input.addEventListener('focus',draw);
  input.addEventListener('click',()=>{if(list.hidden)draw();});
 }
 list.addEventListener('pointerdown',event=>{if(event.target.closest('[data-index]'))event.preventDefault();});
 list.addEventListener('click',event=>{const option=event.target.closest('[data-index]');if(option)pick(Number(option.dataset.index));});
 input.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(list.hidden&&showOnFocus&&event.key==='ArrowDown')draw();
  if(list.hidden)return;
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
  if(event.key==='Enter'&&highlight>=0){event.preventDefault();pick(highlight);return;}
  if((inline||input.isContentEditable)&&event.key==='Enter'){close();return;}
  if(!['ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();
  highlight=highlight<0?(event.key==='ArrowDown'?0:items.length-1):(highlight+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
  [...list.children].forEach((option,i)=>option.setAttribute('aria-selected',String(i===highlight)));
  input.setAttribute('aria-activedescendant',list.children[highlight].id);
  list.children[highlight].scrollIntoView({block:'nearest'});
 });
 const dialog=input.closest('dialog');
 dialog?.addEventListener('scroll',position,{capture:true});
 dialog?.addEventListener('close',()=>{close();dialog.removeEventListener('scroll',position,true);},{once:true});
 return ()=>selected?.value===input.value?familyShop.officialReference(data,selected.id):null;
};
window.catalogueIngredientInput=function(input){
 const choices=new Map(),measures=window.BazarRecipeMeasures;
 const nameOf=text=>model.key(measures.parseIngredient(text).head);
 function ingredient(){
  const line=BazarRecipeWriting.ingredientAtCursor(input);
  if(!line||/^\s*#/u.test(line.text)||measures.ingredientHeading(line.text))return null;
  const name=measures.parseIngredient(line.text).head;
  const start=line.text.lastIndexOf(name);
  return start<0?null:{...line,name,start};
 }
 catalogueProductInput(input,{query:()=>ingredient()?.name||'',anchor:()=>{
  const box=input.getBoundingClientRect(),selection=input.ownerDocument.getSelection();
  const caret=selection?.rangeCount?selection.getRangeAt(0).getBoundingClientRect():null;
  return caret?.height?{left:box.left,width:box.width,top:caret.top,bottom:caret.bottom}:box;
 },choose:product=>{
  const current=ingredient();if(!current?.name)return;
  const selectedLine=current.replace(current.start,current.start+current.name.length,product.name).trim();
  choices.set(selectedLine,product.id);
  choices.set(measures.stripIngredientBullet(selectedLine),product.id);
 }});
 return (recipeId,lines,previous=[])=>{
  const rules=data.ingredientReplacements?.recipes?.[recipeId]||{},selected=new Map();
  function add(text,id){
   const name=nameOf(text);if(!selected.has(name))selected.set(name,new Set());selected.get(name).add(id);
  }
  for(const text of previous){
   const rule=rules[stockTools.key(text)];
   if(rule?.kind==='association'&&rule.target?.type==='catalog'&&!rule.from&&!rule.to)add(text,rule.target.id);
  }
  for(const [text,id] of choices)add(text,id);
  for(const text of lines){
   const sameName=selected.get(nameOf(text));
   const id=choices.get(text)||(!rules[stockTools.key(text)]&&sameName?.size===1?[...sameName][0]:null);
   if(id&&familyShop.officialReference(data,id))ingredientReplacements.put(data,recipeId,text,'recipe',{kind:'association',target:{type:'catalog',id}},stockTools);
  }
 };
};
const before=shoppingCatalogDialog,beforeStock=familyCatalogDialog,model=window.BazarCatalogueFamille;
let opening=0;
function preview(rows){
 const plan=model.plan(data,rows,{updateLinked:true});
 const added=plan.changes.filter(change=>!change.previous).length;
 const draft=structuredClone(data);model.apply(draft,plan);const inventory=model.reconciliation(draft);
 const linked=inventory.links.length;
 familyModal('<h2>Aperçu du catalogue</h2><p>'+added+' nouveaux produits · '+(plan.changes.length-added)+' fiches complétées · '+linked+
  ' liens possibles avec le Stock</p>'+(plan.pending.length?'<details><summary>'+plan.pending.length+' rapprochements à vérifier</summary><ul>'+
  plan.pending.map(row=>'<li>'+esc(row.name)+' · '+esc(row.reason)+'</li>').join('')+'</ul></details>':'')+
  '<p>Les quantités et rangements restent tels qu’ils ont été saisis.</p>'+
  '<button type="button" id="familyApplyCatalogue">Appliquer</button> <button type="button" id="familyBackCatalogue">Retour</button>');
 $('#familyBackCatalogue').onclick=()=>shoppingCatalogDialog();
 $('#familyApplyCatalogue').disabled=!plan.changes.length&&!linked;
 $('#familyApplyCatalogue').onclick=()=>{
  if(familyCommit(()=>{
   const fresh=model.plan(data,rows,{updateLinked:true});
   const fingerprint=value=>JSON.stringify(value.changes.map(c=>[c.card.sourceCatalogueId||c.card.name,c.previous,c.stockIds]));
   if(fingerprint(fresh)!==fingerprint(plan))throw Error('Le catalogue a changé. Refaire l’aperçu.');
   model.apply(data,fresh);
   model.reconcile(data);
  },false)){familyShop.invalidateProductReadCache();shoppingCatalogDialog();}
 };
}
function controls(result){
 if((data.shoppingCatalog||[]).some(model.selectable))return result;
 const stamp=++opening,heading=$('#dialog h2');
 if(!heading)return result;
 let tools=$('#dialog .family-tools');
 if(!tools){tools=document.createElement('div');tools.className='family-tools';heading.after(tools);}
 const button=document.createElement('button');button.type='button';button.textContent='Intégrer le catalogue';
 const upload=document.createElement('input');upload.type='file';upload.accept='.xlsx';upload.hidden=true;
 const excel=document.createElement('button');excel.type='button';excel.textContent='Importer un Excel';
 const load=async get=>{
  try{const rows=await get();if(stamp===opening&&tools.isConnected)preview(rows);}
  catch(error){toast(error.message);}
 };
 button.onclick=()=>load(async()=>{const response=await fetch('catalogue-familial.json');if(!response.ok)throw Error('Le catalogue est indisponible.');return response.json();});
 excel.onclick=()=>upload.click();
 upload.onchange=()=>{const file=upload.files[0];if(file)load(async()=>{const {readExcel}=await import('./catalogue-familial-excel.mjs');return (await readExcel(file)).rows;});};
 tools.append(button,excel,upload);
 const review=window.courseMeasurementReview?.()||[];
 if(review.length){
  const more=document.createElement('button');more.type='button';more.textContent='Ingrédients à vérifier';
  more.onclick=()=>familyModal('<h2>Ingrédients à vérifier</h2><ul>'+review.map(item=>'<li>'+esc(item.name)+' · '+esc(item.courseNote)+'</li>').join('')+'</ul><button data-family-close>Fermer</button>');
  tools.append(more);
 }
 return result;
}
shoppingCatalogDialog=function(...args){return controls(before.apply(this,args));};
familyCatalogDialog=function(...args){return controls(beforeStock.apply(this,args));};
async function reconcileOnReady(){
 if(!window.BazarCloud||visualEditSession||window.BazarCloud.engine.state.conflicts.length)return;
 if((data.shoppingCatalog||[]).some(model.selectable))return;
 if(model.followup(data)&&familyCommit(()=>model.followup(data,true),false)){
  familyShop.invalidateProductReadCache();
  if(!document.querySelector('#dialog')?.open)render();
 }
 if(data.familyShopping?.imports?.[model.bridgeVersion])return;
 try{
  const response=await fetch('catalogue-familial.json',{cache:'no-cache'});
  if(!response.ok)return;
  const rows=await response.json();
  if(window.BazarCloud.engine.state.conflicts.length||visualEditSession||data.familyShopping?.imports?.[model.bridgeVersion])return;
  if(familyCommit(()=>model.integrate(data,rows),false)){familyShop.invalidateProductReadCache();if(!document.querySelector('#dialog')?.open)render();}
 }catch(error){console.warn('Catalogue familial : '+error.message);}
}
document.addEventListener('bazar:ready',()=>{
 if(!window.BAZAR_PHONE){reconcileOnReady();return;}
 if(typeof requestIdleCallback==='function')requestIdleCallback(reconcileOnReady,{timeout:1500});
 else setTimeout(reconcileOnReady,100);
});
})();
