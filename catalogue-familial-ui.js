/* The existing catalogue dialog remains the entry point. */
(function(){
'use strict';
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
document.addEventListener('bazar:ready',async()=>{
 if(!window.BazarCloud||visualEditSession||window.BazarCloud.engine.state.conflicts.length)return;
 if((data.shoppingCatalog||[]).some(model.selectable)){
  const reconciliation=window.BazarCatalogueReconciliation;
  const plan=reconciliation?.planHistorical(data);
  if(plan?.links.length&&familyCommit(()=>{
   reconciliation.applyHistorical(data,plan);familyShop.invalidateProductReadCache();
  },false)&&!document.querySelector('#dialog')?.open)render();
  return;
 }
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
});
})();
