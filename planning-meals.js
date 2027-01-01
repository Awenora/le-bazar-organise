(function(root){
'use strict';
const legacyLabels={midi:'Midi',soir:'Soir'};
const periods=['Midi','Soir','Entrée','Dessert','Goûter'];
const placementOrder=['Entrée','Midi','Dessert','Goûter','Soir'];
const defaultPosition=(slot,meal,index)=>Number.isFinite(meal.position)
 ?meal.position:slot==='midi'?0:slot==='soir'?1:index+2;
function entries(day){
 return Object.entries(day||{}).filter(([,meal])=>meal?.recipeId)
  .map(([slot,meal],index)=>({slot,meal,position:defaultPosition(slot,meal,index)}))
  .sort((a,b)=>a.position-b.position||a.slot.localeCompare(b.slot))
  .map(({slot,meal})=>[slot,meal]);
}
function label(slot,meal){
 return typeof meal?.period==='string'?meal.period:legacyLabels[slot]||'';
}
function newSlot(){return 'repas-'+crypto.randomUUID();}
function beforePeriod(day,period){
 const rank=placementOrder.indexOf(period);
 if(rank<0)return undefined;
 return entries(day).find(([slot,meal])=>placementOrder.indexOf(label(slot,meal))>rank)?.[0];
}
function insert(day,slot,meal,before){
 const current=entries(day).filter(([id])=>id!==slot);
 const found=before?current.findIndex(([id])=>id===before):-1;
 const index=found<0?current.length:found;
 const left=index>0?defaultPosition(...current[index-1],index-1):undefined;
 const right=index<current.length?defaultPosition(...current[index],index):undefined;
 const position=left===undefined?(right??1)-1:right===undefined?left+1:left+(right-left)/2;
 if((left===undefined||left<position)&&(right===undefined||position<right)){
  day[slot]={...meal,position};
  return;
 }
 current.splice(index,0,[slot,meal]);
 current.forEach(([id,value],position)=>{
  if(day[id]!==value||value.position!==position)day[id]={...value,position};
 });
}
const api={entries,label,newSlot,insert,periods,beforePeriod};
root.BazarPlanningMeals=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
