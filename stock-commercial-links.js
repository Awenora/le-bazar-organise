(function(root){
'use strict';
const text=value=>String(value??'').trim();
const normal=value=>text(value).normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/g,'oe').toLowerCase();
const knownShops=/\s+[–—-]?\s*(lidl|intermarche|carrefour|auchan|aldi|leclerc)$/;
function name(value){return normal(value).replace(knownShops,'').replace(/[^a-z0-9]/g,'');}
function withoutSize(value){
 return name(normal(value).replace(knownShops,'').replace(/\s+(?:\d+\s*[x×]\s*)?\d+(?:[.,]\d+)?\s*(?:kg|g|l|ml|cl)(?:\s*[-–—]\s*\d+\s*pieces?)?$/,''));
}
function termsFor(value){
 return normal(value).replace(knownShops,'').replace(/\s+\d+\s+(?:feuilles?|epaisseurs?|rouleaux?)$/,'')
  .replace(/[^a-z0-9]+/g,' ').trim().split(' ')
  .filter(word=>!['a','au','de','du','des','la','le'].includes(word))
  .map(word=>word.length>4?word.replace(/s$/,''):word).join(' ');
}
function labels(card){return text(card?.aliases).split(/[,;\n]/).map(text).filter(Boolean);}
function aliases(card){return labels(card).map(name).filter(Boolean);}
function fingerprint(value){return normal(value).replace(/[^a-z0-9]/g,'');}
function conflicts(actual,expected){return Boolean(actual&&expected&&fingerprint(actual)!==fingerprint(expected));}
function linkPlan(data,review={}){
 const model=root.BazarCatalogueFamille,all=data.shoppingCatalog||[],rows=data.inventory?.items||[];
 const cards=all.filter(model.selectable),byId=new Map(all.map(p=>[p.id,p]));
 const matches=[],pending=[],unlisted=[],measures=[];
 const locations=new Map((data.familyShopping?.stockRooms?.tables||[]).map(t=>[t.id,t]));
 for(const row of rows){
  const legacy=byId.get(row.catalogId),linked=byId.get(row.commercialCatalogId);
  const known=[linked,legacy].filter(model.selectable);
  if(new Set(known.map(p=>p.id)).size>1){
   pending.push({row,choices:known,reason:'Deux références déjà liées'});continue;
  }
  const reviewed=review[row.id]?.name===row.name?review[row.id]:null;
  const redirect=byId.get(legacy?.commercialEquivalentId);
  const anchor=known[0]||(model.selectable(redirect)?redirect:null);
  const confirmed=reviewed?.target&&byId.get(reviewed.target);
  if(anchor){
   matches.push({row,target:anchor,strength:known.length?3:2});
   if(row.quantity>0&&!model.sameStockPackage(row,anchor))measures.push({row,target:anchor});
   continue;
  }
  if(model.selectable(confirmed)){
   matches.push({row,target:confirmed,strength:reviewed.approved?2:1,measureNote:reviewed.countReview});continue;
  }
  if(reviewed?.choices){
   const choices=reviewed.choices.map(id=>byId.get(id)).filter(model.selectable);
   if(choices.length){pending.push({row,choices,reason:reviewed.reason});continue;}
  }
  const terms=new Set([name(row.name),name(legacy?.name),withoutSize(row.name),withoutSize(legacy?.name)].filter(Boolean));
  const wording=new Set([termsFor(row.name),termsFor(legacy?.name)].filter(Boolean));
  const store=legacy?.store||normal(row.name).match(knownShops)?.[1];
  const brand=row.brand||legacy?.brand;
  const code=text(row.commercialReference||legacy?.commercialReference);
  const fresh=root.BazarCommercialCourses?.freshAisle(row.name);
  const shelf=locations.get(row.tableId)?.name||'';
  const possible=cards.map(p=>{
   const exactCode=/^\d{8,14}$/.test(code)&&code===text(p.commercialReference);
   if(/^\d{8,14}$/.test(code)&&/^\d{8,14}$/.test(text(p.commercialReference))&&!exactCode)return null;
   const direct=terms.has(name(p.name));
   const base=terms.has(withoutSize(p.name));
   const synonym=aliases(p).some(term=>terms.has(term));
   const variant=[p.name,...labels(p)].some(label=>wording.has(termsFor(label)));
   if(!exactCode&&!direct&&!base&&!synonym&&!variant)return null;
   if(!exactCode&&/\bepices?\b/.test(normal(shelf))&&root.BazarRecipeMeasures?.excludeFromMenuCourses({head:row.name,qualifiers:[]})&&!direct&&!base&&!root.BazarRecipeMeasures.excludeFromMenuCourses({head:p.name,qualifiers:[]}))return null;
   const source=normal(row.name),target=normal(p.name);
   if(!exactCode&&!direct&&!base&&(/^sauce\b/.test(target)&&!/^sauce\b/.test(source)&&source.split(/\s+/).length===1||
    /^tranches?\b/.test(source)&&/^emince/.test(target)))return null;
   if(!exactCode&&(conflicts(brand,p.brand)||conflicts(store,p.store)))return null;
   const compatiblePack=model.sameStockPackage(row,p);
   const exactBrand=Boolean(brand&&p.brand&&fingerprint(brand)===fingerprint(p.brand));
   const exactStore=Boolean(store&&p.store&&fingerprint(store)===fingerprint(p.store));
   const pack=row.packSize||model.packSize(row.format)||model.packSize(row.unit);
   const selling=model.commercialFields(p);
   const targetPack=selling.purchasePack||model.packSize(selling.purchaseFormat);
   const physicalEvidence=Boolean(pack&&targetPack&&compatiblePack);
   const sameProductForm=Boolean(selling.purchaseUnit&&row.unit&&fingerprint(selling.purchaseUnit).replace(/s$/,'')===fingerprint(row.unit).replace(/s$/,''));
   const sameFreshKind=Boolean(fresh&&fresh===p.family&&fresh===root.BazarCommercialCourses?.freshAisle(p.name)&&sameProductForm);
   const strong=exactCode||compatiblePack&&(direct||base&&(exactBrand||physicalEvidence)||synonym&&(physicalEvidence||exactBrand&&sameProductForm||sameFreshKind));
   const score=exactCode?100:(direct?12:base?9:synonym?8:3)+(exactBrand?5:0)+(exactStore?2:0)+(physicalEvidence?6:0)+(sameFreshKind?4:0)+(sameProductForm?2:0);
   return {p,compatiblePack,strong,score};
  }).filter(Boolean).sort((a,b)=>b.score-a.score);
  const best=possible[0];
  if(!best){unlisted.push({row});continue;}
  if(best.strong&&best.score>(possible[1]?.score||0)){
   matches.push({row,target:best.p,strength:1});
  }else pending.push({row,choices:possible.map(({p})=>p),reason:!best.compatiblePack?'Conditionnement différent':possible.length===1?'Appellation seule': 'Plusieurs références possibles'});
 }
 const links=[],accepted=[];
 for(const match of matches){
  const {row,target,strength}=match;
  const overlaps=matches.some(other=>other!==match&&other.target.id===target.id&&
   other.row.tableId===row.tableId&&other.row.locationId===row.locationId);
  if(overlaps&&strength===1){
   pending.push({row,choices:[target],reason:'Autre comptage de cette référence au même emplacement'});continue;
  }
  accepted.push(match);
  if(strength<3&&row.quantity>0&&(match.measureNote||!model.sameStockPackage(row,target)||(!text(row.unit)&&model.stockUnit(target))))measures.push({row,target,note:match.measureNote});
  if(row.catalogId!==target.id&&row.commercialCatalogId!==target.id)links.push(match);
 }
 return {accepted,links,pending,unlisted,measures};
}
function canonicalize(data,onlyOwner){
 const model=root.BazarCatalogueFamille;
 const cards=new Map((data.shoppingCatalog||[]).map(card=>[card.id,card]));
 const owners=new Map(),rows=data.inventory?.items||[],redirects=[],changes=[];
 for(const row of rows){
  if(!row.catalogId||onlyOwner&&row.catalogId!==onlyOwner)continue;
  if(!owners.has(row.catalogId))owners.set(row.catalogId,[]);
  owners.get(row.catalogId).push(row);
 }
 for(const [id,counts] of owners){
  const legacy=cards.get(id);
  if(!legacy||legacy.active===false||model.selectable(legacy))continue;
  const candidates=new Set(counts.map(row=>row.commercialCatalogId||legacy.commercialEquivalentId));
  if(candidates.size!==1){
   // A previous shared ID can cover two clearly distinct products. Move only
   // the explicitly confirmed rows and leave the old ID with its own product.
   const stays=counts.filter(row=>!row.commercialCatalogId&&name(row.name)===name(legacy.name));
   const confirmed=counts.filter(row=>!stays.includes(row));
   if(!legacy.commercialEquivalentId&&stays.length&&confirmed.length&&confirmed.every(row=>{
    const target=cards.get(row.commercialCatalogId);
    return model.selectable(target)&&name(row.name)===name(target.name)&&name(row.name)!==name(legacy.name);
   })){
    for(const row of confirmed){
     row.catalogId=row.commercialCatalogId;
     delete row.commercialCatalogId;
     changes.push({id:row.id,from:id,to:row.catalogId});
    }
   }
   continue;
  }
  const target=cards.get([...candidates][0]);
  if(!model.selectable(target)||legacy.commercialEquivalentId&&legacy.commercialEquivalentId!==target.id)continue;
  if(!legacy.commercialEquivalentId){
   legacy.commercialEquivalentId=target.id;
   redirects.push({from:legacy.id,to:target.id});
  }
  for(const row of counts){
   row.catalogId=target.id;
   delete row.commercialCatalogId;
   changes.push({id:row.id,from:id,to:target.id});
  }
 }
 return {changes,redirects};
}
function apply(data,review){
 const plan=linkPlan(data,review);
 for(const {row,target,measureNote} of plan.accepted){
  if(row.catalogId!==target.id&&row.commercialCatalogId!==target.id)assign(row,target);
  else setOfficialName(row,target);
  if(measureNote&&row.quantity>0)row.stockCountReview=measureNote;
 }
 plan.canonical=canonicalize(data);
 return plan;
}
function assign(row,target){
 if(!root.BazarCatalogueFamille.selectable(target))throw Error('Choisis une référence du catalogue commercial.');
 // The legacy ID remains available to the existing rules until their own transition.
 if(row.catalogId&&row.catalogId!==target.id)row.commercialCatalogId=target.id;
 else row.catalogId=target.id;
 setOfficialName(row,target);
}
function setOfficialName(row,target){
 if(row.name===target.name)return;
 row.legacyStockName??=row.name;
 row.name=target.name;
}
function restore(data,id,tableId){
 const inventory=data.inventory.items,rooms=data.familyShopping.stockRooms;
 const index=rooms.deletedItems.findIndex(row=>row.id===id);
 if(index<0||inventory.some(row=>row.id===id))throw Error('Cette ligne a déjà été réintégrée.');
 const row=structuredClone(rooms.deletedItems[index]);
 const table=rooms.tables.find(t=>!t.deletedAt&&t.id===(tableId||row.tableId));
 if(!table)throw Error('Choisis un tableau pour réintégrer ce produit.');
 if(table.id!==row.tableId){row.tableId=table.id;row.locationId=table.locationId;}
 inventory.push(row);
 rooms.deletedItems.splice(index,1);
 return row;
}
const api={linkPlan,apply,assign,canonicalize,restore};
root.BazarStockCommercialLinks=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
