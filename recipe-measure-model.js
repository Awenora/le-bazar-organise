(function(root){'use strict';
const ingredientTextKey=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/gi,'oe').toLowerCase();
const ingredientMeasurementKey=(recipeId,text)=>recipeId+'|'+text.trim().replace(/\s+/g,' ');

const measures={
 mg:['mass',.001],g:['mass',1],gr:['mass',1],kg:['mass',1000],ml:['volume',1],cl:['volume',10],dl:['volume',100],l:['volume',1000],
 gramme:['mass',1],kilogramme:['mass',1000],kilo:['mass',1000],litre:['volume',1000],
 milligramme:['mass',.001],millilitre:['volume',1],centilitre:['volume',10],decilitre:['volume',100],
 aukilo:['mass',1000],aukg:['mass',1000],augramme:['mass',1],aulitre:['volume',1000]
};
const measureOf=unit=>measures[ingredientTextKey(unit).replace(/[\s-]/g,'').replace(/s$/,'')];
const symbols={'¼':.25,'½':.5,'¾':.75,'⅓':1/3,'⅔':2/3,'⅛':.125};

const numeric=/(?:\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+\s*[¼½¾⅓⅔⅛]|[¼½¾⅓⅔⅛]|\d+(?:[,.]\d+)?)/.source;
const leading=new RegExp('^('+numeric+')(?:\\s*(?:à|[-–])\\s*('+numeric+'))?\\s*','i');
const tupleUnit=/^(mg|kg|grs?|g|ml|cl|dl|l|milligrammes?|grammes?|kilogrammes?|kilos?|millilitres?|centilitres?|decilitres?|litres?)\b\s*/i;
const spoon=/^(?:c\.?|cuil\.|cuilleres?)\s*(?:a)\s*(soupe|cafe)(?=\s|$)\s*/i;
// A ratio notes how to cook the ingredient without identifying a commercial format.
const cookingRatio=new RegExp('^'+numeric+'\\s*(?:vol(?:\\.|umes?)?|parts?)$','i');
const trailingRatio=new RegExp('[\\s,:–—-]+(?:env\\.?\\s*)?'+numeric+'\\s*(?:vol(?:\\.|umes?)?|parts?)$','i');
const portions=/^(pieces?|unites?|gousses?|tranches?|tran\.|quartiers?|rondelles?|lamelles?|feuilles?|cubes?|portions?|doses?|barres?|tiges?|brins?|pots?|briques?|bouteilles?|flacons?|sachets?|boites?|paquets?|packs?|lots?|barquettes?|bocaux|bocal|bouquets?|bou\.|poignees?|pincees?|pinc\.)(?![a-z])\s*/i;
// Where the noun itself denotes the counted item, the number describes pieces.
const inherentlyCountable=/^(?:avocats?|aubergines?|bananes?|carottes?|citron(?:s)?|concombres?|courgettes?|echalotes?|endives?|galettes?|laitues?|oignons?|oeufs?|oranges?|nems?|samoussas?|beignets?|raviolis?|pains? a burger|filets? de|escalopes? de|cuisses? de|aiguillettes? de|brochettes? de|patates?|poireaux?|poivrons?|pommes? de terre|pommes?|radis|steaks? haches?|tomates?|tortillas?)(?:\s|$)/;
const cutPieces=/^(quartiers?|rondelles?|lamelles?)\s+/i;
const halfPiece=/^demi(?:e)?[\s-]+/i;
const isCulinaryUnit=unit=>/^(?:quartier|demi|rondelle|lamelle|tranche|gousse|poignee|pincee|brin|feuille|portion)$/.test(ingredientTextKey(unit).trim().replace(/s$/,''));
function decimal(text){
 const value=text.trim(),fraction=/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(value),symbol=/^(\d+)?\s*([¼½¾⅓⅔⅛])$/.exec(value);
 if(fraction)return fraction[3]==='0'?null:Number(fraction[1]||0)+Number(fraction[2])/Number(fraction[3]);
 if(symbol)return Number(symbol[1]||0)+symbols[symbol[2]];
 return Number(value.replace(',','.'));
}
const stripArticle=text=>text.trim().replace(/^(?:(?:de|du|des)\s+|d['’])/i,'');
function ingredientParts(text){
 const line=text.trim().replace(/^[•▪*–-]+\s*/u,'')
  .replace(/^(?:pour (?:la|le|les|l['’])\s*[^:]+|sauce|marinade|garniture|a prevoir en plus|à prévoir en plus)\s*:\s*/i,'');
 if(!line)return [];
 return line.split(new RegExp('\\+(?![^()]*\\))|(?<=sel)\\s+et\\s+(?=poivre)|[,;]\\s+(?='+numeric+'\\s+(?:mg|kg|g|ml|cl|l|cuill|c\\.))','i'))
  .map(part=>part.trim()).filter(Boolean);
}
function parseIngredient(raw){
 const source=raw.trim().replace(/^[•▪*–-]+\s*/u,'');
 const approximate=/^(?:environ|à peu près|~)\s*/i.exec(source);
 const wording=source.slice(approximate?.[0].length??0);
 const single=/^une?\s+/i.exec(wording);
 const noun=single?ingredientTextKey(wording.slice(single[0].length)):'';
 const halfOfWhole=halfPiece.test(ingredientTextKey(wording))&&inherentlyCountable.test(ingredientTextKey(wording).replace(halfPiece,''));
 const text=halfOfWhole?'1 '+wording:single&&(spoon.test(noun)||isCulinaryUnit(portions.exec(noun)?.[1])||halfPiece.test(noun)||inherentlyCountable.test(noun))?'1 '+wording.slice(single[0].length):wording;
 const amount=leading.exec(text);
 let body=amount?text.slice(amount[0].length):text;
 let quantity=amount?decimal(amount[1]):null,dimension=null,unit='',multiplier=1,explicitUnit=false;
 const plain=ingredientTextKey(body),measured=tupleUnit.exec(plain),kitchen=spoon.exec(plain),count=portions.exec(plain),half=halfPiece.exec(plain);
 if(amount&&measured){
  [dimension,multiplier]=measureOf(measured[1]);unit=measured[1];explicitUnit=true;body=body.slice(measured[0].length);
 }else if(amount&&kitchen){
  dimension='volume';multiplier=kitchen[1]==='soupe'?15:5;unit='cuillère à '+kitchen[1];explicitUnit=true;body=body.slice(kitchen[0].length);
 }else if(amount&&half){
  unit=dimension='demi';explicitUnit=true;body=body.slice(half[0].length);
 }else if(amount&&count){
  unit=({'tran.':'tranche','bou.':'bouquet','pinc.':'pincee'})[count[1]]||count[1].replace(/s$/,'');dimension=/^(piece|unite)$/.test(unit)?'count':unit;explicitUnit=true;body=body.slice(count[0].length);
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
 const measurement=measureOf(unit),count=/^(?:piece|unite)s?$/.test(ingredientTextKey(unit));
 if(!Number.isFinite(quantity)||quantity<=0||(!measurement&&!count))return null;
 return {quantity:quantity*(measurement?.[1]??1),dimension:measurement?.[0]??'count'};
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


// Conservative stock coverage only, for level culinary spoons. Never a purchase conversion.
// Ingredient weights: https://www.kingarthurbaking.com/learn/ingredient-weight-chart
const spoonStockBounds=[
 [/^farine(?: de ble| complete| blanche| t(?:45|55|65|80|110|150))?$/,0.75],
 [/^sucre(?: blanc| en poudre| semoule| glace| roux)?$/,1.1],
 [/^cacao(?: en poudre| non sucre)?$/,0.6]
];
function spoonStockBound(item,name){
 if(item.unit!=='ml'||!item.uses?.length||
    !item.uses.every(use=>parseIngredient(use.originalText||use.text||'').unit.startsWith('cuillère')))return null;
 const plain=ingredientTextKey(name).trim().replace(/\s+/g,' ');
 return spoonStockBounds.find(([pattern])=>pattern.test(plain))?.[1]??null;
}
const api={ingredientParts,ingredientAlternatives,ingredientTextKey,excludeFromMenuCourses,measureOf,isCulinaryUnit,parseIngredient,spoonStockBound};root.BazarRecipeMeasures=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
