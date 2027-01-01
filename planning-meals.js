(function(root){
'use strict';
const legacyLabels={midi:'Midi',soir:'Soir'};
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
function insert(day,slot,meal,before){
 const current=entries(day).filter(([id])=>id!==slot);
 const index=before?current.findIndex(([id])=>id===before):-1;
 if(index<0&&!day[slot]?.recipeId){
  const position=current.reduce((max,[id,value],i)=>Math.max(max,defaultPosition(id,value,i)),1)+1;
  day[slot]={...meal,position};
  return;
 }
 current.splice(index<0?current.length:index,0,[slot,meal]);
 current.forEach(([id,value],position)=>{
  if(day[id]!==value||value.position!==position)day[id]={...value,position};
 });
}
const api={entries,label,newSlot,insert};
root.BazarPlanningMeals=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
