(function(root){'use strict';
const text=v=>String(v??'').trim();
const key=v=>text(v).normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/g,'oe').toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases=v=>text(v).split(/[,;\n]/).map(text).filter(Boolean);
const unit=v=>key(v).replace(/s$/,'').replace(/^(alapiece|alunite|unite)$/,'piece');
const names=p=>[p.name,...aliases(p.aliases)].map(key).filter(Boolean);
const different=(a,b)=>a&&b&&key(a)!==key(b);
function packSize(value){
 const m=/^(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|l|cl|ml)\s*(?:(?:net(?: égoutté)?|[–-]\s*\d+\s+pièces?))?$/i.exec(text(value));
 if(!m)return;
 return {quantity:Number(m[1]||1)*Number(m[2].replace(',','.')),unit:m[3].toLowerCase()};
}
function productFields(row){
 const result={};
 const fields={name:'name',brand:'brand',store:'store',aisle:'family',aliases:'aliases',pack:'purchaseFormat',format:'purchaseUnit',
  defaultPlace:'defaultPlace',defaultTable:'defaultTable',commercialReference:'commercialReference',commercialUrl:'commercialUrl'};
 for(const [src,dest] of Object.entries(fields))if(text(row[src]))result[dest]=text(row[src]);
 if(result.aliases)result.aliases=aliases(result.aliases).join(', ');
 if(result.commercialUrl&&!/^https?:\/\//i.test(result.commercialUrl))throw Error('Lien commercial invalide pour '+result.name);
 const size=packSize(row.pack);if(size)result.purchasePack=size;
 if(text(row.restockHint)||row.minimumHint!==undefined||row.restockBuyQuantity!==undefined){
  const number=v=>v==null||text(v)===''?null:Number(text(v).replace(',','.'));
  const threshold=number(row.minimumHint),quantity=number(row.restockBuyQuantity);
  if(threshold!==null&&(!Number.isFinite(threshold)||threshold<0)||quantity!==null&&(!Number.isFinite(quantity)||quantity<=0))throw Error('Seuil ou achat Restock invalide pour '+result.name);
  // The spreadsheet records a suggestion. The household keeps its active Restock choices.
  result.catalogueRestock={enabled:key(row.restockHint)==='oui',threshold,quantity,unit:text(row.restockBuyUnit)};
 }
 if(Object.keys(row.customFields||{}).length)result.catalogueMetadata=Object.fromEntries(Object.entries(row.customFields).filter(([k,v])=>!['__proto__','constructor','prototype'].includes(k)&&text(v)).map(([k,v])=>[k,text(v)]));
 return result;
}
function plan(data,rows,{updateLinked=false}={}){
 const products=data.shoppingCatalog||[],inventory=data.inventory?.items||[],changes=[],pending=[],linked=new Set(),source=new Set();
 if(!rows.length)throw Error('Le catalogue est vide.');
 for(const row of rows){
  if(!text(row.name))throw Error('Nom manquant dans le catalogue.');
  const incoming=productFields(row),external=text(row.id);
  const rowKey=external||[incoming.name,incoming.brand,incoming.purchaseFormat,incoming.store].map(key).join('|');
  if(source.has(rowKey))throw Error('Doublon dans le catalogue : '+row.name);source.add(rowKey);
  let target=external&&products.find(p=>p.id===external||p.sourceCatalogueId===external);
  const anchored=Boolean(target);
  if(!target){
   const exact=products.filter(p=>key(p.name)===key(incoming.name));
   const reference=products.filter(p=>incoming.commercialReference&&key(p.commercialReference)===key(incoming.commercialReference)&&!different(p.store,incoming.store));
   const plausible=exact.filter(p=>!different(p.brand,incoming.brand)&&!different(p.store,incoming.store)&&!different(p.purchaseFormat,incoming.purchaseFormat)&&
    (!p.purchaseUnit||!incoming.purchaseUnit||unit(p.purchaseUnit)===unit(incoming.purchaseUnit)));
   if(reference.length===1)target=reference[0];
   else if(plausible.length===1&&exact.length===1&&!plausible[0].sourceCatalogueId)target=plausible[0];
   else if(exact.length||reference.length){pending.push({name:row.name,reason:'Fiche existante à vérifier'});continue;}
  }
  if(target&&linked.has(target.id)){pending.push({name:row.name,reason:'Plusieurs lignes pointent vers la même fiche'});continue;}
  const card={...(target||{}),id:target?.id||external||root.crypto.randomUUID()};
  if(target)linked.add(target.id);
  if(external)card.sourceCatalogueId=external;
  for(const [field,value] of Object.entries(incoming)){
   if(field==='aliases'){card.aliases=[...new Set([...aliases(card.aliases),...aliases(value)])].join(', ');continue;}
   if(field==='catalogueRestock'&&Object.values(value).every(v=>v===null||v===''||v===false)&&card[field])continue;
   if(!target||!card[field]||updateLinked&&anchored&&field!=='purchaseUnit'&&field!=='purchasePack'&&field!=='purchaseFormat')card[field]=value;
  }
  const matches=inventory.filter(r=>!r.catalogId&&names(card).includes(key(r.name))&&unit(r.unit||r.format)&&unit(r.unit||r.format)===unit(card.purchaseUnit));
  const ids=matches.filter(r=>products.every(p=>p.id===card.id||!names(p).includes(key(r.name)))).map(r=>r.id);
  if(!target||JSON.stringify(target)!==JSON.stringify(card)||ids.length)changes.push({card,previous:target?structuredClone(target):undefined,stockIds:ids});
 }
 const counts=new Map();for(const change of changes)for(const id of change.stockIds)counts.set(id,(counts.get(id)||0)+1);
 for(const change of changes)change.stockIds=change.stockIds.filter(id=>counts.get(id)===1);
 return {changes,pending};
}
function apply(data,preview){
 const products=data.shoppingCatalog??=[];
 for(const {card,previous,stockIds} of preview.changes){
  const existing=products.findIndex(p=>p.id===card.id);
  if(previous&&(existing<0||JSON.stringify(products[existing])!==JSON.stringify(previous))||!previous&&existing>=0)throw Error('Le catalogue a changé. Refaire l’aperçu.');
  if(existing<0)products.push(card);else products[existing]=card;
  for(const row of data.inventory?.items||[])if(stockIds.includes(row.id)&&!row.catalogId)row.catalogId=card.id;
 }
}
const api={plan,apply,packSize};root.BazarCatalogueFamille=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
