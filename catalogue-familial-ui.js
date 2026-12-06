/* The existing catalogue dialog remains the entry point. */
(function(){
'use strict';
const before=shoppingCatalogDialog,beforeStock=familyCatalogDialog,model=window.BazarCatalogueFamille;
let opening=0;
function preview(rows){
 const plan=model.plan(data,rows,{updateLinked:true});
 const added=plan.changes.filter(change=>!change.previous).length;
 const linked=plan.changes.reduce((n,change)=>n+change.stockIds.length,0);
 familyModal('<h2>Aperçu du catalogue</h2><p>'+added+' nouveaux produits · '+(plan.changes.length-added)+' fiches complétées · '+linked+
  ' liens possibles avec le Stock</p>'+(plan.pending.length?'<details><summary>'+plan.pending.length+' rapprochements à vérifier</summary><ul>'+
  plan.pending.map(row=>'<li>'+esc(row.name)+' · '+esc(row.reason)+'</li>').join('')+'</ul></details>':'')+
  '<p>Les quantités et rangements restent tels qu’ils ont été saisis.</p>'+
  '<button type="button" id="familyApplyCatalogue">Appliquer</button> <button type="button" id="familyBackCatalogue">Retour</button>');
 $('#familyBackCatalogue').onclick=()=>shoppingCatalogDialog();
 $('#familyApplyCatalogue').disabled=!plan.changes.length;
 $('#familyApplyCatalogue').onclick=()=>{
  if(familyCommit(()=>{
   const fresh=model.plan(data,rows,{updateLinked:true});
   const fingerprint=value=>JSON.stringify(value.changes.map(c=>[c.card.sourceCatalogueId||c.card.name,c.previous,c.stockIds]));
   if(fingerprint(fresh)!==fingerprint(plan))throw Error('Le catalogue a changé. Refaire l’aperçu.');
   model.apply(data,fresh);
  },false)){familyShop.invalidateProductReadCache();shoppingCatalogDialog();}
 };
}
function controls(result){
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
 return result;
}
shoppingCatalogDialog=function(...args){return controls(before.apply(this,args));};
familyCatalogDialog=function(...args){return controls(beforeStock.apply(this,args));};
})();
