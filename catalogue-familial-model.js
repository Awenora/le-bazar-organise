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
function sameStockPackage(row,product,format){
 const old=row?.packSize||packSize(row?.format)||packSize(row?.unit);
 const next=packSize(format)||product?.purchasePack||packSize(product?.purchaseFormat);
 if(!old||!next)return true;
 const scale={g:1,kg:1000,ml:1,cl:10,l:1000};
 return (['g','kg'].includes(old.unit)===['g','kg'].includes(next.unit))&&old.quantity*scale[old.unit]===next.quantity*scale[next.unit];
}
function productFields(row){
 const result={};
 const fields={name:'name',brand:'brand',store:'store',aisle:'family',aliases:'aliases',pack:'purchaseFormat',format:'purchaseUnit',
  defaultPlace:'defaultPlace',defaultTable:'defaultTable',commercialReference:'commercialReference',commercialUrl:'commercialUrl'};
 for(const [src,dest] of Object.entries(fields))if(text(row[src]))result[dest]=text(row[src]);
 if(result.aliases)result.aliases=aliases(result.aliases).join(', ');
 if(result.commercialUrl&&!/^https?:\/\//i.test(result.commercialUrl))throw Error('Lien commercial invalide pour '+result.name);
 const size=packSize(row.pack);if(size?.quantity>0)result.purchasePack=size;
 if([row.restockHint,row.minimumHint,row.restockBuyQuantity,row.restockBuyUnit].some(v=>text(v))){
  const number=v=>v==null||text(v)===''?null:Number(text(v).replace(',','.'));
  const threshold=number(row.minimumHint),quantity=number(row.restockBuyQuantity);
  if(threshold!==null&&(!Number.isFinite(threshold)||threshold<0)||quantity!==null&&(!Number.isFinite(quantity)||quantity<=0))throw Error('Seuil ou achat Restock invalide pour '+result.name);
  // The spreadsheet records a suggestion. The household keeps its active Restock choices.
  result.catalogueRestock={enabled:key(row.restockHint)==='oui',threshold,quantity,unit:text(row.restockBuyUnit)};
 }
 if(Object.keys(row.customFields||{}).length)result.catalogueMetadata=Object.fromEntries(Object.entries(row.customFields).filter(([k,v])=>!['__proto__','constructor','prototype'].includes(k)&&text(v)).map(([k,v])=>[k,text(v)]));
 return result;
}
function excelRow(p){
 const config=p.catalogueRestock||{};
 return {...p,aisle:p.family,pack:p.purchaseFormat,format:p.purchaseUnit,customFields:p.catalogueMetadata,
  restockHint:config.enabled?'Oui':'',minimumHint:config.threshold,restockBuyQuantity:config.quantity,restockBuyUnit:config.unit};
}
function commercialIdentity(a,b){
 if(different(a.store,b.store))return false;
 const url=p=>{
  try{const u=new URL(p.commercialUrl);return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'');}catch{return '';}
 };
 const x=url(a),y=url(b);
 if(x&&y&&x===y)return true;
 const ref=text(a.commercialReference);
 if(/^\d{8,14}$/.test(ref)&&ref===text(b.commercialReference))return true;
 return !!ref&&key(ref)===key(b.commercialReference)&&!(x&&y)&&
  !different(a.brand,b.brand)&&!different(a.purchaseFormat,b.purchaseFormat)&&!different(a.purchaseUnit,b.purchaseUnit);
}
function validateProduct(products,card){
 if(!text(card.name))throw Error('Indique le nom du produit.');
 if(card.commercialUrl){
  let url;
  try{url=new URL(card.commercialUrl);}catch{throw Error('Le lien commercial est invalide.');}
  if(!['https:','http:'].includes(url.protocol))throw Error('Le lien commercial doit commencer par https:// ou http://.');
 }
 const same=(a,b)=>key(a)===key(b);
 const duplicate=products.find(p=>p.id!==card.id&&(
  commercialIdentity(p,card)||
  same(p.name,card.name)&&['brand','store','purchaseFormat','purchaseUnit'].every(field=>same(p[field],card[field]))));
 if(duplicate)throw Error(duplicate.active===false?'Cette référence est dans les produits supprimés. Restaure sa fiche.':'Cette référence existe déjà dans le catalogue.');
}
function saveCard(data,card,previous){
 const products=data.shoppingCatalog??=[];
 const index=products.findIndex(p=>p.id===card.id);
 const current=products[index];
 if(JSON.stringify(current)!==JSON.stringify(previous))throw Error('Cette fiche a changé. Rouvre-la avant de continuer.');
 if(current&&current.active!==false&&card.active===false){
  products[index]=card;
  return;
 }
 if(!current||current.active===false||['name','brand','store','purchaseFormat','purchaseUnit','commercialReference','commercialUrl'].some(field=>text(card[field])!==text(current[field])))validateProduct(products,card);
 if(index<0)products.push(card);else products[index]=card;
 if(current&&(current.store!==card.store||current.family!==card.family)){
  data.shoppingProductRoutes??={};
  const key='catalog:'+card.id;
  const route=data.shoppingProductRoutes[key];
  if(route)data.shoppingProductRoutes[key]={...route,store:card.store,family:card.family};
 }
}
function plan(data,rows,{updateLinked=false,linkStock=false,choices={}}={}){
 const products=data.shoppingCatalog||[],inventory=data.inventory?.items||[],changes=[],pending=[],linked=new Set(),source=new Set();
 if(!rows.length)throw Error('Le catalogue est vide.');
 for(const [rowIndex,row] of rows.entries()){
  if(!text(row.name))throw Error('Nom manquant dans le catalogue.');
  const incoming=productFields(row),external=text(row.id);
  const rowKey=external||[incoming.name,incoming.brand,incoming.purchaseFormat,incoming.store].map(key).join('|');
  if(source.has(rowKey))throw Error('Doublon dans le catalogue : '+row.name);source.add(rowKey);
  let target=external&&products.find(p=>p.id===external||p.sourceCatalogueId===external);
  let anchored=Boolean(target);
  const choice=choices[rowIndex];
  if(!target){
   const exact=products.filter(p=>key(p.name)===key(incoming.name));
   const reference=products.filter(p=>commercialIdentity(p,incoming));
   const plausible=exact.filter(p=>!different(p.brand,incoming.brand)&&!different(p.store,incoming.store)&&!different(p.purchaseFormat,incoming.purchaseFormat)&&
    (!p.purchaseUnit||!incoming.purchaseUnit||unit(p.purchaseUnit)===unit(incoming.purchaseUnit)));
   const candidates=[...new Set([...reference,...exact])];
   if(choice&&choice!=='new'){target=candidates.find(p=>p.id===choice);if(!target)throw Error('Le rapprochement de '+row.name+' doit être revu.');anchored=true;}
   else if(choice!=='new'&&reference.length===1)target=reference[0];
   else if(choice!=='new'&&plausible.length===1&&exact.length===1&&!plausible[0].sourceCatalogueId)target=plausible[0];
   else if(choice!=='new'&&candidates.length){pending.push({rowIndex,name:row.name,reason:'Fiche existante à vérifier',candidates:candidates.map(p=>p.id)});continue;}
  }
  if(target&&linked.has(target.id)){pending.push({name:row.name,reason:'Plusieurs lignes pointent vers la même fiche'});continue;}
  const card={...(target||{}),id:target?.id||external||root.crypto.randomUUID()};
  if(target)linked.add(target.id);
  if(external&&(!target||external!==card.id)&&!card.sourceCatalogueId)card.sourceCatalogueId=external;
  if(!target||!anchored&&external)card.catalogueReference=true;
  for(const [field,value] of Object.entries(incoming)){
   if(field==='aliases'){card.aliases=[...new Set([...aliases(card.aliases),...aliases(value)])].join(', ');continue;}
   if(field==='catalogueRestock'&&Object.values(value).every(v=>v===null||v===''||v===false)&&card[field])continue;
   if(!target||!card[field]||updateLinked&&anchored)card[field]=field==='catalogueMetadata'?{...card[field],...value}:value;
  }
  if(incoming.store&&(!target||card.store!==target.store||!anchored))card.storeConfirmed=true;
  if(incoming.purchaseFormat&&card.purchaseFormat===incoming.purchaseFormat&&!incoming.purchasePack&&target?.purchaseFormat!==card.purchaseFormat)delete card.purchasePack;
  try{if(!target||choice||anchored&&updateLinked)validateProduct([...products,...changes.map(c=>c.card)],card);}
  catch(error){pending.push({rowIndex,name:row.name,reason:error.message});continue;}
  const matches=inventory.filter(r=>!r.catalogId&&names(card).includes(key(r.name))&&unit(r.unit||r.format)&&unit(r.unit||r.format)===unit(card.purchaseUnit));
  const ids=linkStock?matches.filter(r=>products.every(p=>p.id===card.id||!names(p).includes(key(r.name)))).map(r=>r.id):[];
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
  saveCard(data,card,previous);
  for(const row of data.inventory?.items||[])if(stockIds.includes(row.id)&&!row.catalogId)row.catalogId=card.id;
 }
}
const bridgeVersion='catalogue-stock-dec2026';
function label(value){return key(text(value).replace(/[’']/g,' ').replace(/\s+[–—-]\s+(?:Lidl|Intermarché|Carrefour)$/i,'').replace(/\s*\(?\d+(?:[,.]\d+)?\s*(?:kg|g|ml|cl|l)\)?$/i,'').replace(/\b(?:de|du|des|au|aux|a|à|d)\b/gi,''));}
function reconciliation(data){
 const products=data.shoppingCatalog||[],inventory=data.inventory?.items||[],commercial=products.filter(p=>p.active!==false&&(p.sourceCatalogueId||p.catalogueReference));
 const byId=new Map(products.map(p=>[p.id,p])),links=[],review=[];let known=0;
 for(const row of inventory){
  const old=byId.get(row.catalogId),previous=byId.get(row.commercialCatalogId);
  if(old?.sourceCatalogueId||old?.catalogueReference||previous?.sourceCatalogueId||previous?.catalogueReference){known++;continue;}
  const sourceNames=new Set([label(row.name),label(old?.name)].filter(Boolean));
  const explicitSize=row.packSize||packSize(row.format)||packSize(row.unit);
  const normalizedSize=p=>p&&({g:p.quantity,kg:p.quantity*1000,ml:p.quantity,cl:p.quantity*10,l:p.quantity*1000})[key(p.unit)];
  const dimension=p=>['g','kg'].includes(key(p?.unit))?'mass':['ml','cl','l'].includes(key(p?.unit))?'volume':'';
  const candidates=[];
  for(const product of commercial){
   const barcode=row.commercialReference||old?.commercialReference;
   const exactReference=barcode&&key(barcode)===key(product.commercialReference);
   if(barcode&&product.commercialReference&&!exactReference)continue;
   if(different(row.brand||old?.brand,product.brand)||different(old?.store,product.store))continue;
   const direct=sourceNames.has(label(product.name));
   const alias=aliases(product.aliases).some(name=>sourceNames.has(label(name)));
   if(!exactReference&&!direct&&!alias)continue;
   const size=product.purchasePack||packSize(product.purchaseFormat);
   if(explicitSize&&size&&(dimension(explicitSize)!==dimension(size)||normalizedSize(explicitSize)!==normalizedSize(size)))continue;
   const brand=(row.brand||old?.brand)&&key(row.brand||old?.brand)===key(product.brand);
   const evidence=Boolean(brand||explicitSize&&size);
   if(!exactReference&&!direct&&!evidence)continue;
   candidates.push({product,rank:(exactReference?100:0)+(direct?10:0)+(evidence?5:0)});
  }
  candidates.sort((a,b)=>b.rank-a.rank);
  if(!candidates.length)continue;
  if(candidates[1]?.rank===candidates[0].rank){review.push({stockId:row.id,name:row.name,choices:candidates.filter(x=>x.rank===candidates[0].rank).map(x=>x.product.name)});continue;}
  const target=candidates[0].product;
  if(row.catalogId===target.id){known++;continue;}
  links.push({stockId:row.id,productId:target.id,legacyId:row.catalogId||null});
 }
 return {links,review,known};
}
function reconcile(data){
 const result=reconciliation(data),byId=new Map((data.inventory?.items||[]).map(row=>[row.id,row]));
 for(const link of result.links){
  const row=byId.get(link.stockId);
  // Existing IDs still own the household's Restock rules and saved choices.
  if(link.legacyId)row.commercialCatalogId=link.productId;else row.catalogId=link.productId;
 }
 return result;
}
function integrate(data,rows){
 const sync=data.familyShopping??={};sync.imports??={};
 if(sync.imports[bridgeVersion])return sync.imports[bridgeVersion];
 const preview=plan(data,rows);
 apply(data,preview);
 const report=reconcile(data);
 const result={products:rows.length,linked:report.links.length+preview.changes.reduce((n,c)=>n+c.stockIds.length,0),alreadyLinked:report.known,ambiguous:report.review.length};
 if(preview.pending.length)result.pending=preview.pending.map(({name,reason})=>({name,reason}));
 sync.imports[bridgeVersion]=result;
 return result;
}
const api={plan,apply,packSize,reconciliation,reconcile,integrate,bridgeVersion,excelRow,saveCard,productFields,sameStockPackage,key};root.BazarCatalogueFamille=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
