(function(root){'use strict';
const ingredientTextKey=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/gi,'oe').toLowerCase();
const ingredientMeasurementKey=(recipeId,text)=>recipeId+'|'+text.trim().replace(/\s+/g,' ');

const measures={
 mg:['mass',.001],g:['mass',1],gr:['mass',1],kg:['mass',1000],ml:['volume',1],cl:['volume',10],dl:['volume',100],l:['volume',1000],
 gramme:['mass',1],kilogramme:['mass',1000],kilo:['mass',1000],litre:['volume',1000],cuillereasoupe:['volume',15],cuillereacafe:['volume',5],cas:['volume',15],cac:['volume',5],
 milligramme:['mass',.001],millilitre:['volume',1],centilitre:['volume',10],decilitre:['volume',100],
 aukilo:['mass',1000],aukg:['mass',1000],augramme:['mass',1],aulitre:['volume',1000]
};
const measureOf=unit=>measures[ingredientTextKey(unit).replace(/[\s-]/g,'').replace(/s$/,'')];
const symbols={'¼':.25,'½':.5,'¾':.75,'⅓':1/3,'⅔':2/3,'⅛':.125};

const numeric=/(?:\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+\s*[¼½¾⅓⅔⅛]|[¼½¾⅓⅔⅛]|\d+(?:[,.]\d+)?)/.source;
const leading=new RegExp('^('+numeric+')(?:\\s*(?:à|[-–])\\s*('+numeric+'))?\\s*','i');
const tupleUnit=/^(mg|kg|grs?|g|ml|cl|dl|l|milligrammes?|grammes?|kilogrammes?|kilos?|millilitres?|centilitres?|decilitres?|litres?)\b\s*/i;
const spoon=/^(?:(?:c\.?|cuil\.|cuilleres?)\s*a\s*(soupe|cafe)|c\.?\s*a\s*([sc])\.?)(?=\s|$)\s*/i;
// A ratio notes how to cook the ingredient without identifying a commercial format.
const cookingRatio=new RegExp('^'+numeric+'\\s*(?:vol(?:\\.|umes?)?|parts?)$','i');
const trailingRatio=new RegExp('[\\s,:–—-]+(?:env\\.?\\s*)?'+numeric+'\\s*(?:vol(?:\\.|umes?)?|parts?)$','i');
const portions=/^(douzaines?|pieces?|unites?|gousses?|tetes?|tranches?|tran\.|quarts?|quartiers?|rondelles?|lamelles?|feuilles?|cubes?|portions?|doses?|barres?|tiges?|brins?|pots?|briques?|bouteilles?|flacons?|sachets?|boites?|paquets?|packs?|lots?|barquettes?|bocaux|bocal|bouquets?|bou\.|poignees?|pincees?|pinc\.)(?![a-z])\s*/i;
// Where the noun itself denotes the counted item, the number describes pieces.
const inherentlyCountable=/^(?:avocats?|aubergines?|bananes?|carottes?|citron(?:s)?|concombres?|courgettes?|echalotes?|endives?|galettes?|laitues?|oignons?|oeufs?|oranges?|nems?|samoussas?|beignets?|raviolis?|pains? a burger|filets? de|escalopes? de|cuisses? de|aiguillettes? de|brochettes? de|patates?|poireaux?|poivrons?|pommes? de terre|pommes?|radis|steaks? haches?|tomates?|tortillas?)(?:\s|$)/;
const cutPieces=/^(quartiers?|rondelles?|lamelles?)\s+/i;
const fractionPiece=/^(demi(?:e)?|quarts?)[\s-]+/i;
const isCulinaryUnit=unit=>/^(?:quartier|demi|rondelle|lamelle|tranche|gousse|poignee|pincee|brin|feuille|portion)$/.test(ingredientTextKey(unit).trim().replace(/s$/,''));
function decimal(text){
 const value=text.trim(),fraction=/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(value),symbol=/^(\d+)?\s*([¼½¾⅓⅔⅛])$/.exec(value);
 if(fraction)return fraction[3]==='0'?null:Number(fraction[1]||0)+Number(fraction[2])/Number(fraction[3]);
 if(symbol)return Number(symbol[1]||0)+symbols[symbol[2]];
 return Number(value.replace(',','.'));
}
const stripArticle=text=>text.trim().replace(/^(?:(?:de|du|des)\s+|d['’])/i,'');
const stripIngredientBullet=text=>String(text??'').trim().replace(/^(?:(?:[•▪●◦‣∙·‒–—-]\s*)|\*(?!\*)\s*)+/u,'');
function ingredientHeading(text){
 const line=stripIngredientBullet(text);
 const marked=/^#{1,6}\s+(.+)$/.exec(line);
 if(marked)return marked[1].trim().replace(/\s*[:：]$/u,'');
 const label=line.replace(/^(?:\*\*|__)(.+?)(?:\*\*|__)(\s*[:：])?$/u,'$1$2');
 const title=label.replace(/\s*[:：]$/u,'');
 const plain=ingredientTextKey(title);
 if(/^(?:les\s+)?ingredients(?:\s+(?:secs?|liquides?|humides?|de la [^:]+?))?(?:\s+(?:et|&)\s+(?:(?:la|le|les)\s+|l['’])?(?:garniture|sauce|marinade|pate|creme|decoration|montage|dressage|finition|appareil|nappage|glacage))?$/u.test(plain))return title;
 if(/[:：]$/u.test(label)&&/^(?:sauce|marinade|garniture|pate|a prevoir en plus)$/u.test(plain))return title;
 if(/^pour\s+(?:(?:la|le|les)\s+|l['’])/u.test(plain)&&(/[:：]$/u.test(label)||/^(?:pour (?:la|le|les) |pour l['’])(?:sauce|garniture|marinade|pate|creme|decoration|montage|dressage|finition|appareil|nappage|glacage)$/u.test(plain)))return title;
 return '';
}
function ingredientParts(text){
 if(ingredientHeading(text))return [];
 const line=stripIngredientBullet(text)
  .replace(/^(?:pour (?:la|le|les|l['’])\s*[^:]+|sauce|marinade|garniture|a prevoir en plus|à prévoir en plus)\s*:\s*/i,'');
 if(!line)return [];
 return line.split(new RegExp('\\+(?![^()]*\\))|(?<=sel)\\s+et\\s+(?=poivre)|[,;]\\s+(?='+numeric+'\\s+(?:mg|kg|g|ml|cl|l|cuill|c\\.))','i'))
  .map(part=>part.trim()).filter(Boolean);
}
function parseIngredient(raw){
 const source=stripIngredientBullet(raw);
 const approximate=/^(?:environ|à peu près|~)\s*/i.exec(source);
 const wording=source.slice(approximate?.[0].length??0);
 const single=/^une?\s+/i.exec(wording);
 const noun=single?ingredientTextKey(wording.slice(single[0].length)):'';
 const fractionTail=stripArticle(ingredientTextKey(wording).replace(fractionPiece,''));
 const fractionOfWhole=fractionPiece.test(ingredientTextKey(wording))&&
  (tupleUnit.test(fractionTail)||/^douzaine\s/i.test(fractionTail)||inherentlyCountable.test(fractionTail));
 const text=fractionOfWhole?'1 '+wording:single&&(spoon.test(noun)||isCulinaryUnit(portions.exec(noun)?.[1])||/^douzaine\s/i.test(noun)||fractionPiece.test(noun)||inherentlyCountable.test(noun))?'1 '+wording.slice(single[0].length):wording;
 const amount=leading.exec(text);
 let body=amount?text.slice(amount[0].length):text;
 let quantity=amount?decimal(amount[1]):null,dimension=null,unit='',multiplier=1,explicitUnit=false;
 const plain=ingredientTextKey(body),measured=tupleUnit.exec(plain),kitchen=spoon.exec(plain),count=portions.exec(plain),fraction=fractionPiece.exec(plain);
 if(amount&&measured){
  [dimension,multiplier]=measureOf(measured[1]);unit=measured[1];explicitUnit=true;body=body.slice(measured[0].length);
 }else if(amount&&kitchen){
  const kind=kitchen[1]||(kitchen[2]==='s'?'soupe':'cafe');
  dimension='volume';multiplier=kind==='soupe'?15:5;unit='cuillère à '+kind;explicitUnit=true;
  body=body.slice(kitchen[0].length).replace(/^rases?\s+/i,'');
  const heaped=/^bomb[ée]es?\s+/i.exec(body);
  if(heaped){quantity=null;body=body.slice(heaped[0].length);}
 }else if(amount&&fraction){
  explicitUnit=true;body=stripArticle(body.slice(fraction[0].length));
  const factor=fraction[1].startsWith('demi')?.5:.25,tail=ingredientTextKey(body),fractionMeasure=tupleUnit.exec(tail);
  const dozen=/^douzaines?\s+/i.exec(tail);
  if(fractionMeasure){
   unit=fractionMeasure[1];[dimension,multiplier]=measureOf(unit);multiplier*=factor;body=body.slice(fractionMeasure[0].length);
  }else if(dozen){
   unit='pièce';dimension='count';multiplier=12*factor;body=body.slice(dozen[0].length);
  }else unit=dimension=factor===.5?'demi':'quartier';
 }else if(amount&&/^douzaines?$/.test(count?.[1])){
  unit='pièce';dimension='count';multiplier=12;explicitUnit=true;body=body.slice(count[0].length);
 }else if(amount&&count){
  unit=({'tran.':'tranche','bou.':'bouquet','pinc.':'pincee'})[count[1]]||count[1].replace(/s$/,'');dimension=/^(piece|unite|tete)$/.test(unit)?'count':unit;explicitUnit=true;body=body.slice(count[0].length);
 }
 // These cooking expressions identify an ingredient without specifying a measurable amount.
 const informal=/^(?:(?:un|une|quelques)\s+)?(?:(?:petites?\s+)?(?:noisettes?|noix|poignees?|pincees?)\s+(?=de\s|d['’])|filets?\s+(?=d['’]huile\b|de\s+(?:creme|jus|sirop|vinaigre)\b))/i.exec(ingredientTextKey(body));
 if(informal)body=body.slice(informal[0].length);
 // A cutting instruction can identify the product without specifying the quantity to buy.
 const cut=!amount&&cutPieces.exec(ingredientTextKey(body));
 if(cut)body=body.slice(cut[0].length);
 const qualifiers=[...body.matchAll(/\(([^()]*)\)/g)].map(match=>match[1].trim())
  .filter(word=>!/^(ou\b|environ\b|facultatif\b|optionnel\b)/i.test(word)&&!cookingRatio.test(word));
 const parsedHead=stripArticle(body.replace(/\([^()]*\)/g,'').replace(/\s+(?:facultatif|optionnel|q\.?\s*s\.?|pour decorer|pour décorer)\s*$/i,''));
 const head=unit==='bouquet'&&/^garni$/i.test(parsedHead)?'bouquet garni':parsedHead;
 if(amount&&!explicitUnit&&!informal&&inherentlyCountable.test(ingredientTextKey(head)))dimension='count';
 const optional=/\b(?:facultatif|facultative|optionnel|optionnelle|pour d[ée]corer)\b/i.test(body);
 const upper=amount?.[2]?decimal(amount[2]):null;
 let range=upper>quantity&&quantity!==null&&dimension?{min:quantity*multiplier,max:upper*multiplier}:null;
 if(approximate||(amount?.[2]&&upper!==quantity))quantity=null;
 const originalQuantity=quantity;
 if(quantity!==null)quantity*=multiplier;
 // An explicit equivalence in the recipe gives bounds to an informal cooking measure.
 if(!['mass','volume','count'].includes(dimension)){
  const equivalent=/\(\s*environ\s+([^()]*)\)/i.exec(body);
  const bounds=equivalent&&leading.exec(equivalent[1]);
  const equivalentUnit=bounds?.[2]&&ingredientTextKey(equivalent[1].slice(bounds[0].length).trim());
  const measuredUnit=equivalentUnit&&tupleUnit.exec(equivalentUnit);
  if(measuredUnit&&measuredUnit[0]===equivalentUnit){
   const min=decimal(bounds[1]),max=decimal(bounds[2]);
   if(min!==null&&max>min){
    const [basis,factor]=measureOf(measuredUnit[1]);
    dimension=basis;quantity=null;range={min:min*factor,max:max*factor};
   }
  }
 }
 return {head,qualifiers,quantity,range,originalQuantity,dimension,unit,optional,explicitUnit};
}
function ingredientAlternatives(raw){
 const parenthetical=/\s*\(\s*ou\s+((?:\d|[¼½¾⅓⅔⅛])[^)]*)\)/i.exec(raw);
 const text=parenthetical?raw.replace(parenthetical[0],''):raw;
 const alternatives=text.split(/\s+ou\s+(?![^()]*\))/i);
 if(parenthetical)alternatives.push(parenthetical[1]);
 const first=parseIngredient(alternatives[0]);
 return [first,...alternatives.slice(1).map(text=>{
  const parsed=parseIngredient(text);
  return !leading.test(text)&&first.explicitUnit?{...parsed,quantity:first.quantity,range:first.range,dimension:first.dimension,unit:first.unit,explicitUnit:true}:parsed;
 })];
}
function confirmedMeasurement(quantity,unit){
 if(!Number.isFinite(quantity)||quantity<=0||!unit)return null;
 const reading=parseIngredient(quantity+' '+unit+' ingrédient');
 if(!reading.explicitUnit||reading.head!=='ingrédient'||reading.quantity===null)return null;
 return {quantity:reading.quantity,unit:({mass:'g',volume:'ml',count:'pièce'})[reading.dimension]||reading.unit};
}


const folded=ingredientTextKey;
const plainWater=/^eau(?:\s+(?:plate|gazeuse|petillante|minerale|du robinet|de source|de cuisson|pour (?:la )?cuisson|chaude|froide|tiede|bouillante|filtre(?:e)?|potable|q\.?\s*s\.?|a volonte))*$/;
const spices=/^(?:paprika|curry|cumin|curcuma|cannelle|muscade|cardamome|coriandre en (?:grains|poudre)|safran|sumac|carvi|fenugrec|quatre epices|cinq epices|garam masala|ras el hanout|melanges? (?:d['’] ?)?epices|epices|piment d['’]espelette|pimenton|girofle)(?:[\s,.-]|$)/;
const aromatics=/^(?:persil|ciboulette|origan|thym|romarin|basilic|aneth|estragon|sauge|laurier|menthe|coriandre|marjolaine|sarriette|cerfeuil|ail|oignons?|gingembre|piments?|herbes)(?:\s|$)/;
const dried=/\b(?:secs?|seche(?:e)?s?|deshydrate(?:e)?s?|lyophilise(?:e)?s?|moulu(?:e)?s?|en (?:poudre|flocons))\b/;
const fresh=/\b(?:frais|fraiches?)\b/;
function excludeFromMenuCourses({head,qualifiers}){
 const name=folded(head).replace(/\((?:s|es)\)/g,'').replace(trailingRatio,'')
  .replace(/^(?:(?:\d+(?:[,.]\d+)?(?:\s*\/\s*\d+)?|[¼½¾⅓⅔⅛]|une?|quelques)\s*)/,'')
  .replace(/^(?:(?:petite?s?\s+)?pincees?|bou\.|(?:c\.?|cuilleres?)\s*a\s*(?:cafe|soupe))\s*/,'')
  .replace(/^(?:verres?|tasses?|bols?|volumes?|parts?)\s+(?=de\s+|d['’])/,'')
  .replace(/^(?:(?:de|du|des)\s+|d['’])/,'').trim();
 const modifiers=qualifiers.map(folded).filter(word=>!cookingRatio.test(word)).join(' '),description=(name+' '+modifiers).trim().replace(/[,;:.]+$/,'');
 if(plainWater.test(description)||/^(?:(?:gros |fleur de )?sel|poivres?)(?:[\s,.-]|$)/.test(name))return true;
 if(/\b(?:sauce|pate|creme|marinade|plat|soupe)\b/.test(name))return false;
 if(!fresh.test(description)&&(spices.test(name)||
  /^(?:graines?|poudre|clous?) de (?:cumin|coriandre|carvi|girofle|muscade|cannelle|cardamome|fenugrec)\b/.test(name)))return true;
 if(fresh.test(description))return false;
 return /^herbes? de provence(?:\s|$)/.test(name)||(aromatics.test(name)&&dried.test(description));
}


// Reference values with working ranges, in edible weight. Ranges account for normal
// household variation; they are used for planning only, never for inventory writes.
// FDA: https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/nutrition-information-raw-vegetables
// Health Canada: https://food-nutrition.canada.ca/cnf-fce/serving-portion?id=2225
// Ontario: https://www.ontario.ca/page/garlic-production
// King Arthur: https://www.kingarthurbaking.com/learn/ingredient-weight-chart
// USDA: https://fdc.nal.usda.gov/food-details/168877/nutrients
const culinaryReferences=[
 [/^oignons?(?: (?:jaunes?|rouges?|blancs?|doux))?$/,'pièce','g',150,110,190,'un oignon moyen ≈ 150 g'],
 [/^echalotes?$/,'pièce','g',30,20,40,'une échalote ≈ 30 g'],
 [/^carottes?(?: (?:oranges?|jaunes?|violettes?))?$/,'pièce','g',80,60,120,'une carotte moyenne ≈ 80 g'],
 [/^courgettes?$/,'pièce','g',200,150,260,'une courgette moyenne ≈ 200 g'],
 [/^aubergines?$/,'pièce','g',300,200,460,'une aubergine courante ≈ 300 g'],
 [/^poivrons?(?: (?:verts?|rouges?|jaunes?|oranges?|doux))?$/,'pièce','g',150,110,200,'un poivron moyen ≈ 150 g'],
 [/^pommes? de terre(?: (?:classiques?|a salade|a chair ferme))?$/,'pièce','g',150,110,200,'une pomme de terre moyenne ≈ 150 g'],
 [/^tomates?(?: (?:rondes?|en grappes?|grappes?))?$/,'pièce','g',150,110,185,'une tomate moyenne ≈ 150 g'],
 [/^ail(?: blanc| rose| violet)?$/,'pièce','gousse',10,4,20,'une tête d’ail ≈ 10 gousses'],
 [/^(?:jeunes pousses? de )?maches?$/,'poignée','g',25,15,35,'une poignée de mâche ≈ 25 g'],
 [/^(?:jeunes pousses? d['’])?epinards?(?: fraiches?)?$/,'poignée','g',30,20,40,'une poignée d’épinards ≈ 30 g'],
 [/^salade(?: (?:melangee?|verte|verte melangee|mache))?$/,'poignée','g',25,15,35,'une poignée de salade ≈ 25 g'],
 [/^farine(?: de ble| complete| blanche| t(?:45|55|65|80|110|150))?$/,'ml','g',8/15,6.5/15,10/15,'une cuillère à soupe rase de farine ≈ 8 g',true],
 [/^sucre(?: blanc| en poudre| semoule| roux)?$/,'ml','g',13/15,11/15,16/15,'une cuillère à soupe rase de sucre ≈ 13 g',true],
 [/^sucre glace$/,'ml','g',7/15,5/15,10/15,'une cuillère à soupe rase de sucre glace ≈ 7 g',true],
 [/^beurre(?: doux| demi[ -]sel| gateau)?$/,'ml','g',14/15,12/15,16/15,'une cuillère à soupe de beurre ≈ 14 g',true],
 [/^huile(?: d['’]olive| de colza| de tournesol| vegetale)?$/,'ml','g',13.5/15,12.5/15,14.5/15,'une cuillère à soupe d’huile ≈ 13 à 14 g'],
 [/^riz(?: blanc| long| rond| basmati| thai| cru| complet| pour risotto)*(?: cru)?$/,'ml','g',12/15,10/15,15/15,'une cuillère à soupe rase de riz cru ≈ 12 g',true],
 [/^cacao(?: en poudre| non sucre)?$/,'ml','g',5/15,4/15,7/15,'une cuillère à soupe rase de cacao ≈ 5 g',true],
 [/^creme fraiche(?: epaisse| entiere| legere)*(?: \d+\s*%)?$/,'ml','g',14/15,11/15,17/15,'une cuillère à soupe de crème fraîche ≈ 14 g'],
 [/^parmesan(?: rape)?$/,'ml','g',6/15,4/15,9/15,'une cuillère à soupe rase de parmesan râpé ≈ 6 g',true]
];
function levelSpoons(uses){
 return !!uses?.length&&uses.every(use=>{
  if(use.confirmedUnit)return /^cuillère à (?:soupe|café)$/.test(use.confirmedUnit);
  const text=use.originalText||use.text||'';
  return parseIngredient(text).unit.startsWith('cuillère')&&!/\b(?:bombees?|comblees?|bien pleines?)\b/.test(ingredientTextKey(text));
 });
}
function culinaryReferencesFor(name,spoons=false){
 const plain=ingredientTextKey(name).trim().replace(/[()]/g,' ').replace(/\b(?:frais|crue?s?|moyennes?|moyens?|ecrasee?s?|pressee?s?|bio)\b/g,'').replace(/\s+/g,' ').trim();
 return culinaryReferences.filter(([label,,,,,,,spoon])=>label.test(plain)&&(!spoon||spoons));
}
const api={ingredientHeading,stripIngredientBullet,ingredientParts,ingredientAlternatives,confirmedMeasurement,ingredientTextKey,excludeFromMenuCourses,measureOf,isCulinaryUnit,parseIngredient,culinaryReferencesFor,levelSpoons};root.BazarRecipeMeasures=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
