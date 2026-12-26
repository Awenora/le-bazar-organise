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
const containerLabel=v=>/^(boites?|packs?|lots?|paquets?|sachets?|barquettes?|cartons?|bouteilles?|briques?|pots?|flacons?|tubes?|filets?|plaquettes?|rouleaux?|pieces?)$/.test(key(v));
function packageUnitLabel(value){
 const label=text(value),single=/^1\s+(.+)$/.exec(label)?.[1];
 return single&&containerLabel(single)?single:label;
}
const contentsLabel=v=>/^\d+(?:[.,]\d+)?\s*(?:[x×]\s*\d+(?:[.,]\d+)?\s*)?(?:[a-zà-ÿ]+)(?:\s.*)?$/i.test(text(v));
function commercialFields(p){
 const wrapper=packageUnitLabel(p.purchaseFormat);
 if(containerLabel(wrapper)&&contentsLabel(p.purchaseUnit)){
  const {purchasePack,...card}=p;
  const size=packSize(p.purchaseUnit);
  return {...card,purchaseFormat:p.purchaseUnit,purchaseUnit:wrapper,...(size?{purchasePack:size}:{})};
 }
 const purchaseUnit=packageUnitLabel(p.purchaseUnit);
 return purchaseUnit&&purchaseUnit!==p.purchaseUnit?{...p,purchaseUnit}:p;
}
function verified(p){
 return !!p&&p.active!==false&&!p.commercialEquivalentId&&
  (p.catalogueSection==='commercial'||p.catalogueReference||p.sourceCatalogueId);
}
function manualReference(p){return p?.catalogueOrigin==='manuel'&&p.catalogueReference===true&&!!text(p.name);}
function commercialCard(p){
 let card=commercialFields(p);
 const complete=card.catalogueReference&&text(card.name)&&text(card.store)&&text(card.purchaseUnit)&&
  (text(card.commercialUrl)||text(card.commercialReference)||text(card.brand)&&text(card.purchaseFormat));
 if(card.active!==false&&!card.commercialEquivalentId&&(manualReference(card)||complete)&&card.catalogueSection!=='commercial'){
  card={...card,catalogueSection:'commercial'};
 }
 return card;
}
function comparableMeasure(option){
  const u=key(option?.unit),factor={g:1,kg:1000,ml:1,cl:10,l:1000}[u];
  return factor&&option.quantity>0?(['g','kg'].includes(u)?'mass:':'volume:')+(option.quantity*factor):null;
 }
function stockMeasures(row){
 return new Set([row?.packSize,packSize(row?.format),packSize(row?.unit)].map(comparableMeasure).filter(Boolean));
}
function selectable(p){
 return verified(p)&&(p.catalogueSection==='commercial'||manualReference(p));
}
// UI search only. Purchasing, stock identity and recipe matching use their own verified links.
const searchWords=value=>text(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 .replace(/œ/g,'oe').replace(/æ/g,'ae').match(/[a-z0-9]+/g)||[];
function searchForms(word){
 if(word.length<=3||/\d/.test(word))return [word];
 const singular=word.replace(/[sx]$/,'');
 return word.endsWith('aux')?[word,singular,word.slice(0,-3)+'al']:[word,singular];
}
function typoDistance(a,b){
 let previous=Array.from({length:b.length+1},(_,i)=>i),earlier;
 for(let i=1;i<=a.length;i++){
  const row=[i];
  for(let j=1;j<=b.length;j++){
   let cost=Math.min(row[j-1]+1,previous[j]+1,previous[j-1]+Number(a[i-1]!==b[j-1]));
   if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])cost=Math.min(cost,earlier[j-2]+1);
   row.push(cost);
  }
  earlier=previous;previous=row;
 }
 return previous[b.length];
}
function matchWord(term,word,fuzzy){
 if(word===term)return 0;
 const from=searchForms(term),to=searchForms(word);
 if(from.some(form=>to.includes(form)))return 1;
 if(word.startsWith(term))return 2;
 if(word.includes(term))return 3;
 if(!fuzzy||term.length<4||/\d/.test(term+word))return Infinity;
 const limit=term.length>=7?2:1,dist=Math.min(...from.flatMap(a=>to.map(b=>
  Math.abs(a.length-b.length)<=limit?typoDistance(a,b):Infinity)));
 return dist<=limit?5+dist:Infinity;
}
function productSearch(query){
 const terms=[...new Set(searchWords(query))],phrase=terms.join(' ');
 const cache=new Map();
 function rank(value,fuzzy=true){
  const words=searchWords(value);
  if(!words.length)return Infinity;
  const normalized=words.join(' ');
  if(normalized===phrase)return 0;
  if(normalized.startsWith(phrase+' '))return 1;
  if((' '+normalized+' ').includes(' '+phrase+' '))return 2;
  const scores=terms.map(term=>Math.min(...words.map(word=>{
   const id=JSON.stringify([term,word,fuzzy]);
   if(!cache.has(id))cache.set(id,matchWord(term,word,fuzzy));
   return cache.get(id);
  })));
  return 3+Math.max(...scores)*2+scores.reduce((sum,cost)=>sum+cost,0)/terms.length;
 }
 return (name,synonyms=[],details=[])=>!terms.length?0:Math.min(rank(name),
  ...synonyms.map(alias=>rank(alias)+.5),rank([name,...details].filter(Boolean).join(' '),false)+4);
}
function searchProducts(products,query,limit=Infinity,{includeBrand=true,details=()=>[]}={}){
 const rank=productSearch(query);
 return products.map(p=>({p,score:rank(p.name,aliases(p.aliases),[includeBrand?p.brand:'',...details(p)])}))
  .filter(({score})=>Number.isFinite(score)).sort((a,b)=>a.score-b.score||a.p.name.localeCompare(b.p.name,'fr',{numeric:true}))
  .slice(0,limit).map(({p})=>p);
}
function suggestions(data,query,limit=8,options){
 if(!searchWords(query).length)return [];
 return searchProducts((data.shoppingCatalog||[]).filter(selectable),query,limit,options);
}
const officialFields=['name','brand','store','family','aliases','purchaseFormat','purchaseUnit','purchasePack','commercialReference','commercialUrl'];
function prepareCommercialCatalogue(data,officialRows){
 const rows=new Map(officialRows.map(row=>[row.id,row]));
 const cards=new Map((data.shoppingCatalog||[]).map(card=>[card.id,card]));
 if(rows.size!==officialRows.length||[...rows.keys()].some(id=>!cards.has(id)))throw Error('Identifiants du catalogue Excel à vérifier.');
 const updates=new Map(officialRows.map(row=>[row.id,commercialFields(productFields(row))]));
 const products=(data.shoppingCatalog||[]).map(card=>{
  if(!rows.has(card.id)){
   const current=commercialCard(card);
   if(current.catalogueOrigin&&selectable(current))return current;
   // An old reference flag alone does not establish a commercial origin.
   if(current.catalogueSection==='commercial'&&current.catalogueReference&&!current.commercialEquivalentId&&
    current.store&&current.purchaseUnit&&(current.commercialUrl||current.commercialReference)){
    return {...current,catalogueOrigin:'manuel'};
   }
   return card;
  }
  const current={...card,catalogueOrigin:'excel',catalogueSection:'commercial',catalogueReference:true};
  delete current.commercialEquivalentId;
  for(const field of officialFields){
   if(Object.hasOwn(updates.get(card.id),field))current[field]=updates.get(card.id)[field];
   else delete current[field];
  }
  return current;
 });
 return products;
}
const activationFields={
 catalogue:new Set([...officialFields,'catalogueOrigin','catalogueSection','catalogueReference','commercialEquivalentId']),
 stock:new Set(['name','legacyStockName','catalogId','commercialCatalogId','stockCountReview'])
};
function planActivation(data,source){
 const stockRelease=source?.version===2;
 if(source?.kind!=='bazar-commercial-activation'||!stockRelease&&source.version!==1||
    !Array.isArray(source.records)||source.records.length>2000||
    stockRelease&&(!Array.isArray(source.additions)||source.additions.length>500))throw Error('Dossier d’activation non reconnu.');
 const inventory={catalogue:new Map((data.shoppingCatalog||[]).map(row=>[row.id,row])),stock:new Map((data.inventory?.items||[]).map(row=>[row.id,row]))};
 const equal=(a,b)=>JSON.stringify(a,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v)===
  JSON.stringify(b,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
 const edits=[],conflicts=[],seen=new Set();
 for(const entry of source.records){
  const fields=activationFields[entry.group];
  if(!(fields instanceof Set)||typeof entry.id!=='string'||!Array.isArray(entry.fields))throw Error('Ligne d’activation invalide.');
  const row=inventory[entry.group].get(entry.id);
  if(!row){conflicts.push(entry.id);continue;}
  for(const field of entry.fields){
   const key=entry.group+':'+entry.id+':'+field.key;
   const releaseField=stockRelease&&(entry.group==='stock'?['tableId','locationId'].includes(field.key):field.key==='active'&&field.after===true);
   if((!fields.has(field.key)&&!releaseField)||seen.has(key))throw Error('Champ d’activation inattendu.');
   seen.add(key);
   if(equal(row[field.key],field.after))continue;
   if(!equal(row[field.key],field.before)){conflicts.push(row.name);continue;}
   edits.push({group:entry.group,row,key:field.key,after:field.after});
  }
 }
 const additions=[];
 if(stockRelease){
  const cards=new Map((data.shoppingCatalog||[]).map(card=>[card.id,structuredClone(card)]));
  const places=new Map((data.familyShopping?.stockRooms?.tables||[]).filter(table=>!table.deletedAt).map(table=>[table.id,table.locationId]));
  const stockEdits=new Map();
  for(const edit of edits){
   const {row,key,after}=edit;
   if(edit.group==='catalogue'){
    const card=cards.get(row.id);
    if(after===undefined)delete card[key];else card[key]=after;
   }else{
    if(!stockEdits.has(row.id))stockEdits.set(row.id,{row:{...row},fields:new Set()});
    const pending=stockEdits.get(row.id);
    pending.row[key]=after;pending.fields.add(key);
   }
  }
  const supplied=new Set();
  for(const card of source.additions){
   if(typeof card?.id!=='string'||!card.id||supplied.has(card.id)||!selectable(card)||!text(card.name)||
      Object.keys(card).some(key=>key!=='id'&&key!=='active'&&!activationFields.catalogue.has(key)))throw Error('Nouvelle fiche d’activation invalide.');
   supplied.add(card.id);
   if(cards.has(card.id)){
    if(!equal(cards.get(card.id),card))conflicts.push(card.name);
    continue;
   }
   cards.set(card.id,card);
   additions.push(card);
  }
  const official=[...cards.values()].filter(selectable);
  for(const card of additions){
   if(official.some(other=>other.id!==card.id&&names(other).includes(key(card.name))))conflicts.push(card.name);
  }
  const changedCards=new Set([...additions.map(card=>card.id),...edits.filter(edit=>edit.group==='catalogue').map(edit=>edit.row.id)]);
  for(const card of official){
   if(changedCards.has(card.id))try{validateProduct(official,card);}catch{conflicts.push(card.name);}
  }
  for(const {row,fields} of stockEdits.values()){
   if(fields.has('catalogId')&&!selectable(cards.get(row.catalogId)))conflicts.push(row.name);
   if((fields.has('tableId')||fields.has('locationId'))&&(!places.has(row.tableId)||places.get(row.tableId)!==row.locationId))conflicts.push(row.name);
  }
 }
 return {edits,additions,conflicts:[...new Set(conflicts)]};
}
function applyActivation(data,source){
 const plan=planActivation(data,source);
 if(plan.conflicts.length)throw Error('Des fiches ont changé. Actualise le rapprochement avant de continuer.');
 for(const {row,key,after} of plan.edits){
  if(after===undefined)delete row[key];else row[key]=structuredClone(after);
 }
 if(plan.additions.length)(data.shoppingCatalog??=[]).push(...plan.additions.map(card=>structuredClone(card)));
 return plan.edits.length+plan.additions.length;
}
function sameStockPackage(row,product,format){
 const p=product&&commercialFields(product),recorded=stockMeasures(row);
 if(recorded.size>1)return false;
 const next=comparableMeasure(packSize(format)||p?.purchasePack||packSize(p?.purchaseFormat));
 return !recorded.size||!next||recorded.has(next);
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
 if(different(a.store,b.store)||different(a.brand,b.brand))return false;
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
 card=commercialCard(card);
 const equivalent=current&&current.catalogueSection!=='commercial'&&!current.commercialEquivalentId&&
  products.filter(p=>p.id!==card.id&&selectable(p)&&commercialIdentity(commercialFields(p),card));
 if(equivalent?.length===1){
  const target=equivalent[0];
  const occupied=new Set(products.filter(p=>p.id!==card.id&&p.id!==target.id&&verified(p)).flatMap(names));
  target.aliases=[...new Map([...aliases(target.aliases),card.name,...aliases(card.aliases)]
   .filter(name=>key(name)!==key(target.name)&&(!occupied.has(key(name))||aliases(target.aliases).includes(name))).map(name=>[key(name),name])).values()].join(', ');
  products[index]={...card,catalogueSection:'historical',commercialEquivalentId:target.id};
  return;
 }
 if(!current||current.active===false||['name','brand','store','purchaseFormat','purchaseUnit','commercialReference','commercialUrl'].some(field=>text(card[field])!==text(current[field])))validateProduct(selectable(card)?products.filter(p=>selectable({...p,active:true})):products,card);
 if(index<0)products.push(card);else products[index]=card;
 if(current&&(current.store!==card.store||current.family!==card.family)){
  data.shoppingProductRoutes??={};
  const key='catalog:'+card.id;
  const route=data.shoppingProductRoutes[key];
  if(route)data.shoppingProductRoutes[key]={...route,store:card.store,family:card.family};
 }
}
function plan(data,rows,{updateLinked=false,linkStock=false,commercialOnly=false,choices={}}={}){
 const all=data.shoppingCatalog||[],products=commercialOnly?all.filter(selectable):all,inventory=data.inventory?.items||[],changes=[],pending=[],linked=new Set(),source=new Set();
 if(!rows.length)throw Error('Le catalogue est vide.');
 for(const [rowIndex,row] of rows.entries()){
  if(!text(row.name))throw Error('Nom manquant dans le catalogue.');
  const incoming=commercialFields(productFields(row)),external=text(row.id);
  const rowKey=external||[incoming.name,incoming.brand,incoming.purchaseFormat,incoming.store].map(key).join('|');
  if(source.has(rowKey))throw Error('Doublon dans le catalogue : '+row.name);source.add(rowKey);
  let target=external&&products.find(p=>p.id===external||p.sourceCatalogueId===external);
  if(commercialOnly&&!target&&external&&all.some(p=>p.id===external||p.sourceCatalogueId===external)){
   pending.push({rowIndex,name:row.name,reason:'Identifiant d’une ancienne fiche conservée en archive'});continue;
  }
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
  if(commercialOnly&&!target)Object.assign(card,{catalogueOrigin:'excel',catalogueSection:'commercial'});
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
function stockLinks(){return root.BazarStockCommercialLinks||(typeof module!=='undefined'&&module.exports?require('./stock-commercial-links.js'):null);}
function reconciliation(data){
 const {accepted,links,pending}=stockLinks().linkPlan(data);
 return {
  known:accepted.length-links.length,
  links:links.map(({row,target})=>({stockId:row.id,productId:target.id,legacyId:row.catalogId||null})),
  review:pending.map(({row,choices,reason})=>({stockId:row.id,name:row.name,choices:choices.map(card=>card.name),reason}))
 };
}
function reconcile(data){
 const result=reconciliation(data),byId=new Map((data.inventory?.items||[]).map(row=>[row.id,row]));
 const cards=new Map((data.shoppingCatalog||[]).map(p=>[p.id,p]));
 for(const link of result.links){
  const row=byId.get(link.stockId),target=cards.get(link.productId),spelling=text(row.name);
  stockLinks().assign(row,target);
  if(spelling&&!names(target).includes(key(spelling))&&![...cards.values()].some(p=>p.id!==target.id&&verified(p)&&names(p).includes(key(spelling)))){
   target.aliases=[...aliases(target.aliases),spelling].join(', ');
  }
 }
 result.canonical=stockLinks().canonicalize(data);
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
function followup(data,apply=false){
 const products=data.shoppingCatalog||[];
 const updated=products.map(p=>verified(p)?commercialCard(p):p);
 const view={...data,shoppingCatalog:updated};
 const changes=updated.some((p,i)=>p!==products[i])||reconciliation(view).links.length>0;
 if(changes&&apply){
  data.shoppingCatalog=updated;
  reconcile(data);
 }
 return changes;
}
function stockUnit(product){
 if(!verified(product))return '';
 const model=root.BazarCommercialCourses;
 return model?.commercialUnit(model.describe(product))||commercialFields(product).purchaseUnit||'';
}
function setStockCount(row,quantity,product){
 row.quantity=quantity;
 const managed=stockUnit(product);
 if(quantity==null||!managed)return;
 if(!row.catalogId)row.catalogId=product.id;
 row.unit=managed;
 const details=commercialFields(product);
 delete row.format;
 delete row.packSize;
 // Keep one record of the package actually counted, even if the Catalogue changes later.
 const size=details.purchasePack||packSize(details.purchaseFormat);
 if(size)row.packSize=structuredClone(size);
 else if(details.purchaseFormat)row.format=details.purchaseFormat;
}
const api={selectable,suggestions,searchProducts,productSearch,prepareCommercialCatalogue,planActivation,applyActivation,plan,apply,packSize,packageUnitLabel,reconciliation,reconcile,followup,integrate,bridgeVersion,excelRow,saveCard,productFields,sameStockPackage,conflictingStockMeasurement:row=>stockMeasures(row).size>1,commercialFields,verified,stockUnit,setStockCount,key};root.BazarCatalogueFamille=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
