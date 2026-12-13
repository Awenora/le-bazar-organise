/* Keep historical product records addressable by ID. Only the catalogue listing is filtered. */
(function(root){'use strict';
const normalize=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/g,'oe').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const aliases=value=>String(value||'').split(/[,;\n]/).map(s=>s.trim()).filter(Boolean);
const name=value=>normalize(value).replace(/\b(\d+)\s*(g|kg|ml|cl|l)(?: net(?: egoutte)?)?$/,'').trim();
const equivalentName=value=>name(value).split(' ').filter(token=>!['a','au','aux','de','du','des','d','la','le','l','les'].includes(token)).join(' ');
const comparableLabel=value=>root.BazarCommercialCourses?.matchKey(name(value))||equivalentName(value);
const productLabels=p=>[p.name,...aliases(p.aliases).filter(alias=>!root.BazarCommercialCourses?.namesComponent(p.name,alias))];
const different=(a,b)=>a&&b&&normalize(a)!==normalize(b);
const code=value=>/^\d{8,14}$/.test(String(value||'').trim())?String(value).trim():'';
function url(value){try{const u=new URL(value);return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'');}catch{return '';}}
function exactCode(a,b){
 return !!(code(a.commercialReference)&&code(a.commercialReference)===code(b.commercialReference)||
  url(a.commercialUrl)&&url(a.commercialUrl)===url(b.commercialUrl));
}
function score(a,b,explicit){
 if(different(a.store,b.store)||different(a.brand,b.brand))return 0;
 const model=root.BazarCatalogueFamille;
 const writtenPack=/\b(\d+(?:[,.]\d+)?\s*(?:kg|g|ml|cl|l))\)?$/i.exec(a.name)?.[1];
 const format=a.purchaseFormat||writtenPack;
 const count=value=>Number(/^\s*(\d+)\s*[x×]/i.exec(value||'')?.[1]||1);
 if(!model.sameStockPackage({format},b)||different(format,b.purchaseFormat)&&
  !(model.packSize(format)&&model.packSize(b.purchaseFormat)&&count(format)===count(b.purchaseFormat)))return 0;
 const equivalentUnit=(left,right)=>root.BazarCommercialCourses?.unitKey(left)===root.BazarCommercialCourses?.unitKey(right);
 if(a.purchaseUnit&&b.purchaseUnit&&!equivalentUnit(a.purchaseUnit,b.purchaseUnit))return 0;
 if(exactCode(a,b))return 100;
 if(code(a.commercialReference)&&code(b.commercialReference)||url(a.commercialUrl)&&url(b.commercialUrl))return 0;
 const brand=Boolean(a.brand&&b.brand);
 const pack=Boolean(model.packSize(format)&&model.packSize(b.purchaseFormat));
 const direct=normalize(a.name)===normalize(b.name);
 const equivalent=equivalentName(a.name)===equivalentName(b.name);
 const synonym=productLabels(b).slice(1).some(s=>comparableLabel(s)===comparableLabel(a.name));
 if(direct&&(explicit||brand||pack))return 80;
 if((direct||equivalent)&&a.store&&b.store)return 60;
 if((synonym||name(a.name)===name(b.name))&&(brand||pack||explicit))return 50;
 return 0;
}
function commercial(d,p){
 if(!p?.commercialEquivalentId)return p;
 return (d.shoppingCatalog||[]).find(q=>q.id===p.commercialEquivalentId&&q.active!==false)||p;
}
function validateManifest(source){
 if(source?.kind!=='bazar-catalogue-reconciliation'||source.version!==1||!Array.isArray(source.commercial)||!Array.isArray(source.historical))throw Error('Dossier de rapprochement non reconnu.');
 const ids=new Set();
 for(const row of [...source.commercial,...source.historical]){
  if(typeof row.id!=='string'||!row.id||ids.has(row.id)||typeof row.name!=='string'||!row.name.trim())throw Error('Identifiant manquant ou en double dans le dossier.');
  ids.add(row.id);
 }
 if(!source.commercial.length||!source.historical.length||ids.size>5000)throw Error('Le dossier de rapprochement est incomplet.');
 const commercialIds=new Set(source.commercial.map(r=>r.id));
 for(const row of source.historical)if(row.target&&!commercialIds.has(row.target))throw Error('Une fiche historique pointe vers une référence inconnue.');
}
function enrichedCard(card,row){
 const details=root.BazarCatalogueFamille.productFields(row);
 const fields=['brand','store','family','purchaseFormat','purchaseUnit','purchasePack','commercialReference','commercialUrl','defaultPlace','defaultTable'];
 const enriched={...card,catalogueSection:'commercial'};
 const legacyUnconfirmed=!card.storeConfirmed&&!card.commercialUrl&&!card.commercialReference&&!card.brand;
 for(const field of fields)if(details[field]&&(!card[field]||field==='store'&&legacyUnconfirmed&&details.commercialReference))enriched[field]=details[field];
 if(enriched.store&&details.store===enriched.store&&details.commercialReference)enriched.storeConfirmed=true;
 if(details.aliases){
  const values=new Map([...aliases(details.aliases),...aliases(enriched.aliases)].map(value=>[normalize(value),value]));
  enriched.aliases=[...values.values()].join(', ');
 }
 return enriched;
}
function plan(d,source){
 validateManifest(source);
 const products=d.shoppingCatalog||[],model=root.BazarCatalogueFamille,byId=new Map(products.map(p=>[p.id,p]));
 const commercial=source.commercial.map(row=>{const card=byId.get(row.id);return card&&enrichedCard(card,row);});
 if(commercial.some(p=>!p))throw Error('Certaines références commerciales sont absentes de ce catalogue. Attends que la synchronisation soit terminée.');
 const active=commercial.filter(p=>p.active!==false);
 const entries=[],conflicts=[];
 const inventoryIds=new Set((d.inventory?.items||[]).map(row=>row.catalogId));
 for(const meta of source.historical){
  const card=byId.get(meta.id);
  if(!card||card.active===false)continue;
  // A product enriched since the workbook export keeps its commercial listing.
  const newerCommercial=Boolean(card.catalogueReference&&
   (card.commercialUrl&&!meta.commercialUrl||card.commercialReference&&!meta.commercialReference));
  if(newerCommercial||card.catalogueOrigin==='manuel'&&model.selectable(card))continue;
  const matches=active.map(p=>({p,score:score(card,p,meta.target===p.id)})).filter(x=>x.score).sort((a,b)=>b.score-a.score);
  const proposed=matches[0];
  const collision=proposed&&active.some(p=>p.id!==proposed.p.id&&
   (name(p.name)===name(card.name)||aliases(p.aliases).some(a=>name(a)===name(card.name))));
  const target=proposed&&(!matches[1]||matches[1].score!==proposed.score)&&
   (!collision||proposed.score>=80)?proposed.p:null;
  // A genuinely separate commercial item stays visible even when the input listed it for review.
  const keep=Boolean(meta.supplementary&&!target&&(
   url(card.commercialUrl)||code(card.commercialReference)||(card.brand&&card.store&&card.purchaseFormat&&card.purchaseUnit)));
  const household=Boolean(meta.supplementary&&!target&&!keep&&(inventoryIds.has(card.id)||card.restock));
  if(!target&&(matches.length||collision||active.some(p=>[p.name,...aliases(p.aliases)].some(a=>name(a)===name(card.name)))))conflicts.push(card.id);
  entries.push({card,target,keep,household});
 }
 return {commercial,entries,conflicts};
}
function apply(d,source){
 const {commercial:commercialCards,entries,conflicts}=plan(d,source);
 const byId=new Map((d.shoppingCatalog||[]).map(p=>[p.id,p]));
 const merged=new Map(),restockIds=new Set((d.shoppingCatalog||[]).filter(p=>p.restock?.mode==='automatic').map(p=>p.id));
 for(const card of commercialCards)Object.assign(byId.get(card.id),card);
 for(const {card,target,keep,household} of entries){
  card.catalogueSection=keep?'commercial':household?'household':'historical';
  if(!target)continue;
  if(card.commercialEquivalentId&&card.commercialEquivalentId!==target.id)continue;
  card.commercialEquivalentId=target.id;
  const safeAliases=[card.name].filter(a=>{
   const term=normalize(a);
   return term&&!commercialCards.some(p=>p.id!==target.id&&[p.name,...aliases(p.aliases)].some(s=>normalize(s)===term));
  });
  const retained=new Map([target.name,...aliases(target.aliases),...safeAliases].map(a=>[normalize(a),a]));
  retained.delete(normalize(target.name));
  target.aliases=[...retained.values()].join(', ');
  byId.get(target.id).aliases=target.aliases;
  merged.set(card.id,target);
 }
 let links=0;
 for(const row of d.inventory?.items||[]){
  const target=merged.get(row.catalogId);
  if(!target||row.commercialCatalogId||!root.BazarCatalogueFamille.sameStockPackage(row,target))continue;
  row.commercialCatalogId=target.id;
  links++;
 }
 return {commercial:commercialCards.length,additional:entries.filter(e=>e.keep).length,household:entries.filter(e=>e.household).length,historical:entries.filter(e=>!e.keep&&!e.household).length,
  merged:merged.size,links,ambiguous:conflicts.length,retainedRestock:entries.filter(e=>restockIds.has(e.card.id)).length};
}
function planHistorical(d){
 const model=root.BazarCatalogueFamille,products=d.shoppingCatalog||[],active=products.filter(model.selectable),rows=d.inventory?.items||[];
 const mapped=new Map(active.map(p=>[p.id,p])),byLabel=new Map(),byCode=new Map();
 function index(map,term,p){if(!term)return;if(!map.has(term))map.set(term,new Set());map.get(term).add(p);}
 for(const p of active){
  for(const term of productLabels(p))index(byLabel,comparableLabel(term),p);
  index(byCode,code(p.commercialReference),p);index(byCode,url(p.commercialUrl),p);
 }
 const owners=new Map();
 for(const row of rows){if(!owners.has(row.catalogId))owners.set(row.catalogId,[]);owners.get(row.catalogId).push(row);}
 const activeRestock=new Set(products.filter(p=>p.active!==false&&p.restock?.mode==='automatic').map(p=>p.commercialEquivalentId||p.id));
 const used=new Set((d.manualShopping||[]).map(row=>row.catalogId));
 for(const rules of [d.ingredientReplacements?.habitual,...Object.values(d.ingredientReplacements?.recipes||{})])
  for(const rule of Object.values(rules||{}))if(!rule.disabled&&rule.target?.type==='catalog')used.add(rule.target.id);
 const links=[],pending=[];
 for(const card of products){
  if(card.active===false||mapped.has(card.id)||card.commercialEquivalentId||!['historical','household'].includes(card.catalogueSection))continue;
  const term=comparableLabel(card.name);
  const compact=new Set([...(byLabel.get(term)||[]),...(byCode.get(code(card.commercialReference))||[]),...(byCode.get(url(card.commercialUrl))||[])]);
  const ranked=[...compact].map(p=>({p,rank:score(card,p,false)})).filter(({rank})=>rank).sort((a,b)=>b.rank-a.rank);
  const first=ranked[0];
  const exactName=first?.rank===60&&compact.size===1&&normalize(card.name)===normalize(first.p.name);
  const anchored=exactName||first?.rank>=80&&first.rank!==(ranked[1]?.rank||0)?first.p:null;
  const known=root.BazarCommercialCourses?.historicalEquivalent(card,ranked.map(({p})=>p));
  const linked=owners.get(card.id)||[];
  const alreadyLinked=mapped.get(linked[0]?.commercialCatalogId);
  const saved=alreadyLinked&&compact.has(alreadyLinked)&&linked.every(row=>row.commercialCatalogId===alreadyLinked.id)?alreadyLinked:null;
  const target=saved||(anchored&&known&&anchored.id!==known.id?null:anchored||known);
  const choices=[...compact].filter(p=>!different(card.store,p.store)&&!different(card.brand,p.brand)&&
   (term.includes(' ')||comparableLabel(p.name).split(' ').includes(term)&&name(p.name).startsWith(name(card.name)+' ')||comparableLabel(p.name)===term));
  const safeStock=target&&linked.every(row=>(!mapped.has(row.commercialCatalogId)||row.commercialCatalogId===target.id)&&model.sameStockPackage(row,target));
  if(target&&safeStock)links.push({card,target,rows:linked});
  else if((linked.some(row=>!mapped.has(row.commercialCatalogId))||used.has(card.id)||card.restock?.mode==='automatic')&&(target||choices.length)){
   pending.push({card,choices:target?[target]:choices,reason:target?'Comptage ou liaison existante à confirmer':'Référence à confirmer'});
  }
 }
 const renewals=new Map();
 for(const {card,target} of links)if(card.restock?.mode==='automatic')renewals.set(target.id,(renewals.get(target.id)||0)+1);
 const accepted=links.filter(({card,target})=>{
  if(card.restock?.mode!=='automatic'||!activeRestock.has(target.id)&&renewals.get(target.id)===1)return true;
  pending.push({card,choices:[target],reason:'Plusieurs réglages Restock à préserver'});
  return false;
 });
 return {links:accepted,pending};
}
function applyHistorical(d,plan=planHistorical(d)){
 const labels=new Map();
 for(const p of (d.shoppingCatalog||[]).filter(root.BazarCatalogueFamille.selectable))for(const value of [p.name,...aliases(p.aliases)]){
  const key=comparableLabel(value);
  if(!labels.has(key))labels.set(key,new Set());
  labels.get(key).add(p.id);
 }
 for(const {card,target} of plan.links){
  const term=comparableLabel(card.name);
  if(!labels.has(term))labels.set(term,new Set());
  labels.get(term).add(target.id);
 }
 for(const {card,target,rows} of plan.links){
  const term=comparableLabel(card.name),owners=labels.get(term);
  if(term&&normalize(card.name)!==normalize(target.name)&&(!owners||owners.size===1&&owners.has(target.id))){
   target.aliases=[...new Map([...aliases(target.aliases),card.name].map(value=>[normalize(value),value])).values()].join(', ');
   labels.set(term,new Set([target.id]));
  }
  card.commercialEquivalentId=target.id;
  for(const row of rows)if(!row.commercialCatalogId)row.commercialCatalogId=target.id;
 }
 return plan;
}
const api={validateManifest,plan,apply,commercial,planHistorical,applyHistorical};
root.BazarCatalogueReconciliation=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
