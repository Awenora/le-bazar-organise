(function(root){'use strict';
const normal=v=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/g,'oe').toLowerCase().replace(/[^a-z0-9]/g,'');
const measureOf=unit=>root.BazarRecipeMeasures.measureOf(unit);

const wrapperUnits = new Map([
  ['pack', 'packs'], ['lot', 'lots'], ['paquet', 'paquets'],
  ['sachet', 'sachets'], ['boite', 'boîtes'], ['barquette', 'barquettes'],
  ['carton', 'cartons']
]);

function unitKey(value) {
  const cleaned = value?.trim().toLowerCase() || '';
  const wrapper = /^(pack|lot|paquet|sachet|bo[iî]te|barquette|carton)s?\s+de\s+\d+/.exec(cleaned);
  return normal(wrapper?.[1] || cleaned).replace(/s$/, '').replace(/^aukilo$/,'kg').replace(/^(alapiece|alunite|unite)$/,'piece');
}

const allowsFraction=unit=>Boolean(measureOf(unitKey(unit)));
const validQuantity = (quantity,unit) => Number.isFinite(quantity) && quantity>=0 &&
  (allowsFraction(unit) || Number.isSafeInteger(quantity));

const countedContents='briques?|bouteilles?|bo[iî]tes?|pots?|rouleaux?|pi[eè]ces?|unit[eé]s?|tranches?|sachets?|barres?|doses?|cubes?|portions?|feuilles?';
const packCount=new RegExp('(?:^|[\\s(–—-])(?:(\\d+)\\s*[×x]\\s*)?(\\d+)\\s+('+countedContents+')\\b','i');
function contents(product) {
  const pack = product.pack?.trim() || '';
  const format = product.format?.trim() || '';
  const explicitCount = /\b(?:lot|pack|paquet|sachet|bo[iî]te|barquette|carton)s?\s+de\s+(\d+)\b\s*([a-zà-ÿ]+)?/i;
  const namedCount=packCount.exec(pack);
  const unitCount=namedCount?[namedCount[0],Number(namedCount[1]||1)*Number(namedCount[2]),namedCount[3]]:null;
  const measuredPack = /^(\d+)\s*[×x]\s*\d+(?:[,.]\d+)?\s*(?:mg|kg|g|ml|cl|dl|l)\b/i;
  const candidates = [
    pack.match(explicitCount), unitCount, pack.match(measuredPack),
    /^\s*[x×]\s*(\d+)\s*$/i.exec(pack),
    format.match(explicitCount), /(?:^|\s)[x×]\s*(\d+)\s*$/i.exec(product.name || '')
  ].filter(Boolean);
  if (!candidates.length || new Set(candidates.map(match => Number(match[1]))).size !== 1) return null;
  const quantity = Number(candidates[0][1]);
  if (!Number.isSafeInteger(quantity) || quantity <= 1) return null;
  const formatKey = unitKey(format);
  const namedUnit = candidates.find(match => match[2])?.[2];
  if(new Set(candidates.map(match=>unitKey(match[2])).filter(Boolean)).size>1)return null;
  return { quantity, innerUnit: unitKey(namedUnit) || (wrapperUnits.has(formatKey) && !/s$/i.test(format) ? '' : formatKey) };
}

function commercialUnit(product) {
  const format = product.format?.trim() || '';
  const formatKey = unitKey(format);
  if(measureOf(formatKey))return formatKey;
  const pack = contents(product);
  if (!pack) return formatKey==='piece'?'pièce':format;
  if (formatKey === pack.innerUnit) return 'packs';
  return wrapperUnits.get(formatKey) || 'packs';
}

function purchaseUnit(product) {
  const explicit=product.restockBuyUnit?.trim();
  return explicit?(unitKey(explicit)==='pack'?'packs':explicit):commercialUnit(product);
}
function stockUnit(product, stock) {
  return (product?commercialUnit(product):'')||stock?.unit||'';
}
function unitCapacity(product,dimension,unit){
 if(!dimension)return null;
 const base=measureOf(unit);
 if(base)return base[0]===dimension?base[1]:null;
 if(dimension==='count'&&['alunite','alapiece','piece','unite'].includes(unitKey(unit)))return 1;
 const pack=product.pack||'';
 if(!['mass','volume'].includes(dimension)){
  const count=contents(product);
  return count?.innerUnit===(dimension==='count'?'piece':unitKey(dimension))?count.quantity:null;
 }
 const namedMultiplier=new RegExp('\\b(\\d+)\\s+(?:'+countedContents+')\\s+(?:de\\s+|d[’\'])(?=\\s*\\d)','gi');
 const measured=[...pack.replace(namedMultiplier,'$1 × ').matchAll(/(?:(\d+)\s*[×x]\s*)?(\d+(?:[,.]\d+)?)\s*(mg|kg|g|ml|cl|dl|l)\b/gi)]
  .flatMap(([,multiplier,value,mass])=>{
   const measure=measureOf(mass);return measure[0]===dimension?[(Number(multiplier)||1)*Number(value.replace(',','.'))*measure[1]]:[];
  });
 // Multiple different amounts in the same dimension are not interchangeable (net / drained, for example).
 if(measured.length)return new Set(measured).size===1?measured[0]:null;
 const structured=product.purchasePack,structuredUnit=measureOf(structured?.unit);
 return structuredUnit?.[0]===dimension&&structured.quantity>0?structured.quantity*structuredUnit[1]:null;
}

function stockIncrement(product, stock, unit) {
  const counted = unitKey(stock.unit), purchased = unitKey(unit);
  if (counted === purchased) return { multiplier: 1, unit: stock.unit };
  const comparable=measureOf(unit),countMeasure=measureOf(stock.unit),commercial=unitKey(commercialUnit(product));
  if(comparable||countMeasure){
    if(comparable&&countMeasure&&comparable[0]===countMeasure[0])return {multiplier:comparable[1]/countMeasure[1],unit:stock.unit};
    if(comparable&&counted===commercial){
      const capacity=unitCapacity(product,comparable[0],stock.unit);
      if(capacity)return {multiplier:comparable[1]/capacity,unit:stock.unit};
    }
    if(countMeasure&&purchased===commercial){
      const capacity=unitCapacity(product,countMeasure[0],unit);
      if(capacity)return {multiplier:capacity/countMeasure[1],unit:stock.unit};
    }
  }
  const pack = contents(product);
  if (pack?.innerUnit && purchased && counted &&
      purchased===commercial && counted === pack.innerUnit) {
    return { multiplier: pack.quantity, unit: stock.unit };
  }
  if (pack?.innerUnit && counted===commercial && purchased === pack.innerUnit) {
    return { multiplier: 1 / pack.quantity, divisor: pack.quantity, unit: stock.unit };
  }
  // With an empty stock there is no previous quantity to reinterpret.
  return stock.quantity === 0 ? { multiplier: 1, unit } : null;
}

// Keep old recorded data intact. Use a legacy count only when its physical amount
// can be expressed in the catalogue unit without guessing.
const folded=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/gi,'oe').toLowerCase();
const tokens=value=>folded(value).match(/[a-z0-9]+/g)||[];
const filler=new Set(['de','du','des','d','l','le','la','les','au','aux','a']);
const key=value=>tokens(value).filter(word=>!filler.has(word)).map(word=>word.length>3?word.replace(/[sx]$/,''):word).join(' ');
const forms=new Map([['hachee','hache'],['hachees','hache'],['rapee','rape'],['fumees','fume'],['fumee','fume'],['sechee','seche'],['sechees','seche'],['marinee','marine'],['espagnole','espagnol'],['mexicaine','mexicain'],['orientale','oriental']]);
const species=['boeuf','porc','poulet','veau','dinde','agneau','mouton','canard','soja','vegetal','vegetale'];
const groundTerms=new Set(['steak','viande','hache',...species]);
const ingredientWords=text=>key(text).split(' ').filter(Boolean).map(word=>forms.get(word)||word);
const phraseKey=text=>[...ingredientWords(text)].sort().join(' ');
function preparedAlias(text){
 const words=ingredientWords(text);
 const modifier=words.find(word=>word==='marine'||word==='marinee');
 const hasStyle=/\b(?:a l['’]|a la |au |aux |facon |style )/i.test(folded(text));
 return modifier&&hasStyle?words.filter(word=>word!==modifier).sort().join(' '):'';
}
function namesComponent(productName,alias){
 const parts=String(productName||'').split(/\s+(?:et|avec|accompagn[ée]s? de)\s+/i);
 const term=phraseKey(labelWithoutSize(alias));
 return parts.slice(1).some(part=>phraseKey(labelWithoutSize(part))===term);
}
const namedSize=/[\s(–—-]+(\d+(?:[,.]\d+)?\s*(?:mg|kg|g|ml|cl|dl|l))\)?$/i;
const labelWithoutSize=value=>String(value??'').replace(namedSize,'').trim();
function packageMeasure(product){
 const fields=root.BazarCatalogueFamille.commercialFields(product);
 const parse=root.BazarCatalogueFamille.packSize;
 const sizes=[fields.purchasePack,parse(fields.purchaseFormat),parse(String(fields.name??'').match(namedSize)?.[1])].flatMap(pack=>{
  const measure=pack&&measureOf(pack.unit);
  return measure&&pack.quantity>0?[measure[0]+':'+(measure[1]*pack.quantity)]:[];
 });
 return sizes.length&&new Set(sizes).size===1?sizes[0]:null;
}
function historicalEquivalent(owner,catalogue){
 const model=root.BazarCatalogueFamille;
 if(!['historical','household'].includes(owner?.catalogueSection))return null;
 const barcode=product=>String(product.commercialReference||'').trim().match(/^\d{8,14}$/)?.[0];
 const url=product=>{try{const u=new URL(product.commercialUrl);return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'');}catch{return '';}};
 const comparable=catalogue.filter(product=>model.selectable(product));
 const coded=comparable.filter(product=>barcode(owner)&&barcode(owner)===barcode(product)||url(owner)&&url(owner)===url(product));
 if(coded.length)return coded.length===1?coded[0]:null;
 const size=packageMeasure(owner);
 if(!size)return null;
 const phrase=phraseKey(labelWithoutSize(owner.name));
 if(!phrase)return null;
 const oldUnit=unitKey(owner.purchaseUnit);
 const singleWrapping=['paquet','sachet','barquette','boite'];
 const compatibleUnit=unit=>!oldUnit||!unit||oldUnit===unit||
  (oldUnit==='paquet'&&singleWrapping.includes(unit));
 const count=product=>Number(/^\s*(\d+)\s*[x×]/i.exec(product.purchaseFormat||'')?.[1]||1);
 const matches=comparable.filter(product=>packageMeasure(product)===size&&count(owner)===count(product)&&
  (!barcode(owner)||!barcode(product)||barcode(owner)===barcode(product))&&
  (!owner.store||!product.store||normal(owner.store)===normal(product.store))&&
  (!owner.brand||!product.brand||normal(owner.brand)===normal(product.brand))&&
  compatibleUnit(unitKey(product.purchaseUnit))&&
  [product.name,...String(product.aliases||'').split(/[,;\n]/)].some(term=>phraseKey(labelWithoutSize(term))===phrase));
 return matches.length===1?matches[0]:null;
}
function groundSpecies(text){
 const words=ingredientWords(text);
 if(!words.includes('hache')||!words.every(word=>groundTerms.has(word)))return null;
 const specific=species.filter(word=>words.includes(word));
 if(specific.length>1)return null;
 return specific[0]||(words.includes('steak')?'boeuf':words.includes('viande')?'generic':null);
}
function commercialGroundProduct(product){
 const words=ingredientWords(product.name),specific=species.filter(word=>words.includes(word));
 if(!words.includes('hache')||specific.length>1||words.some(word=>['pane','assaisonne','marine','farce'].includes(word)))return null;
 return specific[0]||(words.includes('steak')?'boeuf':null);
}
const equivalentWords=(head,qualifiers)=>[head,...qualifiers].join(' ');
const commonWording=new Map([['poulet escalope','blancs de poulet'],['escalope poulet','blancs de poulet'],
 ['salade verte melangee','salade verte'],['salade melange','salade verte'],['creme fraiche epaisse','creme fraiche']]);
function catalogueIndex(products,aliasesFromLinks){
 const terms=new Map(),entries=[],legacyTerms=new Map();
 for(const product of products){
  if(product.active===false)continue;
  const aliases=String(product.aliases||'').split(/[,;\n]/).filter(alias=>!namesComponent(product.name,alias)),names=[product.name,...aliases];
  const entry={product,terms:names.map(name=>ingredientWords(labelWithoutSize(name))),ground:commercialGroundProduct(product)};
  entries.push(entry);
  for(const name of names){
   const phrase=phraseKey(labelWithoutSize(name));if(!phrase)continue;
   if(!terms.has(phrase))terms.set(phrase,new Map());
   terms.get(phrase).set(product.id,product);
  }
 }
 const byId=new Map(products.map(product=>[product.id,product]));
 for(const {target,names} of aliasesFromLinks){
  const product=byId.get(target);
  if(!product)continue;
  for(const name of names){
   const phrase=phraseKey(labelWithoutSize(name));
   if(!phrase||namesComponent(product.name,name))continue;
   if(!legacyTerms.has(phrase))legacyTerms.set(phrase,new Map());
   legacyTerms.get(phrase).set(target,product);
  }
 }
 return {terms,entries,legacyTerms};
}
// Fresh variants can answer an unqualified recipe. A named variant remains a constraint.
const freshFamilies=new Map([
 ['oignon',new Set(['jaune','rouge','blanc','doux','nouveau'])],
 ['tomate',new Set(['cerise','grappe','ronde','allongee','roma','coeur de boeuf','rouge','jaune','verte'])],
 ['poivron',new Set(['rouge','vert','jaune','orange','doux'])],
 ['carotte',new Set(['orange','jaune','violette','primeur'])]
]);
function freshIngredient(text){
 const plain=folded(text).replace(/[()]/g,' ').replace(/\b(?:fraiches?|frais|bio|emincee?s?|hachee?s?|pelee?s?|coupee?s?)\b/g,'').replace(/\s+/g,' ').trim();
 const [word,...details]=plain.split(' ');
 const family=word.replace(/s$/,'');
 const variants=freshFamilies.get(family);
 const variant=details.map(value=>value.replace(/s$/,'')).join(' ');
 if(variants&&(!variant||variants.has(variant)))return {family,variant,key:[family,variant].filter(Boolean).join(' ')};
}
function isFreshProduce(text){
 const plain=folded(text).replace(/[-’']/g,' ').replace(/\s+/g,' ').trim();
 if(/\b(?:surgel\w*|congel\w*|conserv\w*|cuisin\w*|frit\w*|sech\w*|sauce|pulpe|coulis|puree|compote|jus|sirop|vinaigre|boite|bocal|poudre|moul\w*|deshydrate\w*)\b/.test(plain))return false;
 return Boolean(freshIngredient(plain))||/^(?:abricots?|ail|ananas|asperges?|aubergines?|avocats?|bananes?|betteraves?|brocolis?|butternut|celeris?|champignons?|choux?|citrons?|clementines?|concombres?|courges?|courgettes?|echalotes?|endives?|epinards?|persil|coriandre|basilic|menthe|ciboulette|fraises?|framboises?|gingembre frais|haricots? verts?|kiwis?|laitues?|maches?|mandarines?|mangues?|melons?|myrtilles?|navets?|nectarines?|oranges?|pamplemousses?|pasteques?|patates? douces?|peches?|petits? pois|poireaux?|poires?|pommes?(?: de terre)?|potimarrons?|potirons?|radis|raisins?|roquette|salades?)(?:\s|$)/.test(plain);
}
function freshAisle(text){
 if(isFreshProduce(text))return 'Fruits et légumes';
 const words=folded(text).replace(/[-’']/g,' ').replace(/\s+/g,' ').trim();
 if(/\b(?:surgel\w*|congel\w*|conserv\w*|cuisin\w*|precuit\w*|cuit\w*|pane\w*|fum\w*|sech\w*|sauce|bouillon|nuggets|cordon\w*|jambon|lardons?|saucissons?|bacon|charcuterie|roti cuit|reste\w*)\b/.test(words))return '';
 const animal='(?:boeuf|porc|veau|agneau|mouton|poulet|dinde|canard|lapin|viande)';
 const cut='(?:aiguillette|bavette|blanc|brochette|cote|cotelette|cuisse|epaule|escalope|gigot|jarret|emince|entrecote|filet|hach[ei]|magret|medaillon|osso bucco|paupiette|paleron|macreuse|gite|pilon|rumsteck|r[oô]ti|saut[eé]|steak|tournedos|tranche)s?';
 const beefCut='(?:paleron|macreuse|gite|jumeau|tende de tranche|plat de cotes?|merlan de boeuf|onglet|hampe|faux filet|basse cote|tendron)s?';
 const specific=new RegExp('^'+cut+'(?: de| d| du)? '+animal+'(?:\\s|$)');
 const namedBeefCut=new RegExp('^(?:boeuf )?'+beefCut+'(?:\\s|,|/|$)');
 return specific.test(words)||namedBeefCut.test(words)||new RegExp('^'+animal+'(?:$| (?:hach[ee]e?s?|cru[e]?s?|frais|fraiches?|fermier|entier[e]?|en (?:morceaux|cubes|des|tranches)|'+cut+'(?:\\s|,|/|$)))').test(words)||
  /^(?:biftecks?|steaks? hach[eé]s?|entrecotes?|rumstecks?|tournedos)(?:\s|$)/.test(words)?'Viandes':'';
}
function freshMatches(product,wanted){
 const aisle=normal(product.aisle);
 if(aisle&&!['fruitsetlegumes','fruitlegumes','legumes','legumesfrais'].includes(aisle))return false;
 const name=freshIngredient(product.name);
 if(name&&name.family!==wanted.family)return false;
 if(name?.variant)return !wanted.variant||name.variant===wanted.variant;
 const aliases=String(product.aliases||'').split(/[,;\n]/).map(freshIngredient).filter(alias=>alias?.family===wanted.family);
 if(!name&&(!aisle||!aliases.length||/\b(?:conserve|frit|cuit|sech|surgele|sauce|pulpe|puree)/.test(folded(product.name))))return false;
 if(!wanted.variant)return true;
 const variants=new Set(aliases.filter(alias=>alias.variant).map(alias=>alias.variant));
 return variants.size===1&&variants.has(wanted.variant);
}

const preparation=new Set(['emince','emincee','hache','ecrase','ecrasee','coupe','coupee','decoupe','decoupee','pele','pelee','cisele','ciselee']);
const namedCheeses=['gruyere','emmental','parmesan','grana','cheddar','mozzarella','comte','gouda','feta'];
function compatibleProducts({head,qualifiers},{terms,entries,legacyTerms}){
 const candidates=new Map(),combined=equivalentWords(head,qualifiers),ground=groundSpecies(combined);
 const produce=freshIngredient(combined);
 if(produce)return {products:entries.filter(({product})=>freshMatches(product,produce)).map(({product})=>product),
  reason:'Produit frais absent du catalogue'};
 const add=products=>{for(const product of products??[])candidates.set(product.id,product);};
 const exact=text=>terms.get(phraseKey(text))?.values();
 add(exact(combined));
 const prepared=preparedAlias(combined);
 if(!candidates.size&&prepared)add(terms.get(prepared)?.values());
 const standard=commonWording.get(key(combined))||commonWording.get(key(head));
 if(standard)add(exact(standard));
 if(ground){
  for(const entry of entries){
   if(entry.ground&&(ground==='generic'?entry.ground==='boeuf':entry.ground===ground))candidates.set(entry.product.id,entry.product);
  }
  if(ground!=='generic')for(const [id,product] of candidates){if(commercialGroundProduct(product)!==ground)candidates.delete(id);}
 }
 if(key(head)===key('Frites surgelées'))add(entries.filter(({product})=>key(product.name).startsWith('frite four ')).map(entry=>entry.product));
 const details=qualifiers.map(key).filter(word=>!['frais','frai','liquide','primeur','epaisse'].includes(word));
 if(!candidates.size&&details.length){
  const required=[...ingredientWords(head),...details.flatMap(ingredientWords)];
  // Each candidate term must describe the full ingredient. Words from separate aliases cannot be combined.
  add(entries.filter(entry=>entry.terms.some(words=>required.every(word=>words.includes(word)))).map(entry=>entry.product));
  if(!candidates.size){
   const alternatives=[...(exact(head)||[])];
   const inCans=details.every(detail=>detail==='conserve');
   const attested=inCans?alternatives.filter(product=>/\b(?:boite|bocal|conserve)s?\b/i.test(folded(product.format+' '+product.name))):[];
   if(attested.length)add(attested);
   else return {products:alternatives,requiresChoice:true,reason:alternatives.length?'Variante à choisir':'Produit absent du catalogue sous cette variante'};
  }
 }
 if(!candidates.size&&!ground){
  add(exact(head));
  const words=ingredientWords(head);
  if(!candidates.size&&words.some(word=>preparation.has(word))&&!words.some(word=>species.includes(word)||word==='viande'))
   add(exact(words.filter(word=>!preparation.has(word)).join(' ')));
 }
 if(!candidates.size&&!ground){
  const recovered=legacyTerms.get(phraseKey(combined));
  if(recovered?.size===1)add(recovered.values());
 }
 const wanted=ingredientWords(combined).find(word=>namedCheeses.includes(word));
 if(wanted&&candidates.size){
  const authentic=[...candidates.values()].filter(product=>ingredientWords(product.name).includes(wanted));
  if(!authentic.length)return {products:[...candidates.values()],requiresChoice:true,reason:'Substitution à confirmer'};
  candidates.clear();add(authentic);
 }
 if(key(head)===key('paprika doux'))for(const [id,product] of candidates){if(key(product.name).startsWith('kit '))candidates.delete(id);}
 return {products:[...candidates.values()],reason:candidates.size?'Plusieurs références possibles':'Produit absent du catalogue'};
}
function describe(product){const p=root.BazarCatalogueFamille?.commercialFields(product||{})||product||{};return {...p,pack:p.purchaseFormat||p.pack||'',format:p.purchaseUnit||p.format||'',aisle:p.family||p.aisle||''};}
function index(products,aliasesFromLinks=[]){return catalogueIndex(products.filter(root.BazarCatalogueFamille.selectable).map(describe),aliasesFromLinks);}
function candidates(ingredient,catalogue){
 const readings=root.BazarRecipeMeasures.ingredientAlternatives(ingredient);
 const matches=readings.flatMap(reading=>{
  const size=reading.head.match(namedSize)?.[1];
  const result=compatibleProducts(size?{...reading,head:labelWithoutSize(reading.head)}:reading,catalogue);
  if(result.requiresChoice)return [];
  if(!size)return result.products;
  const expected=packageMeasure({purchaseFormat:size});
  return expected?result.products.filter(product=>packageMeasure(product)===expected):[];
 });
 return [...new Map(matches.map(p=>[p.id,p])).values()];
}
const api={unitKey,unitCapacity,stockIncrement,commercialUnit,purchaseUnit,describe,index,candidates,historicalEquivalent,matchKey:text=>root.BazarRecipeMeasures.ingredientAlternatives(text).map(({head,qualifiers})=>phraseKey(equivalentWords(head,qualifiers))).filter(Boolean).sort().join('|'),sameIngredientLabel:(a,b)=>{const label=phraseKey(labelWithoutSize(a));return !!label&&label===phraseKey(labelWithoutSize(b));},freshIngredient,isFreshProduce,freshAisle,groundSpecies};root.BazarCommercialCourses=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
