/* Keep purchase identities stable independent from the displayed table. */
(function(){'use strict';
 const isAuto=item=>!!item.automaticRestock;
 const destination=item=>familyShop.routeFor(data,item,stockTools);
 function savedIdentity(item){if(!isAuto(item)||item.identity)return null;const first='manual:'+item.key,wk=datekey(page==='Courses'?coursesWeek():week);const valid=id=>{try{const v=JSON.parse(id);return v.length===3&&v[0]===first?v:null;}catch{return null;}};
  const ids=[...new Set(['shoppingQuantities','shoppingCaddie','shoppingExcluded'].flatMap(field=>Object.keys(data[field]?.[wk]||{})).filter(id=>valid(id)))];
  if(ids.length===1)return valid(ids[0]);if(ids.length>1)return null;
  const record=data.automaticRestock?.[item.automaticRestock.catalogId];return record?.key===item.key?valid(record.identity):null;
 }
 const oldStore=storeOf,oldFamily=familyOf;
 storeOf=function(item){if(!isAuto(item))return oldStore(item);if(item.identity)return destination(item).store||'Autres';return savedIdentity(item)?.[1]||oldStore(item);};
 familyOf=function(item){if(!isAuto(item))return oldFamily(item);if(item.identity)return 'Restock';return savedIdentity(item)?.[2]||oldFamily(item);};
})();
