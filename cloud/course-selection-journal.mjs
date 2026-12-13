import {equal} from './records.mjs?v=synchronisation-comparaison-1';

const fields=['shoppingCaddie','shoppingExcluded','shoppingStockReceipts'];
export const courseWeekSelection=(view,week)=>Object.fromEntries(fields
  .filter(key=>Object.hasOwn(view[key]||{},week))
  .map(key=>[key,structuredClone(view[key][week])]));

export function applyCourseWeekSelection(view,week,selection){
  for(const key of fields){
    if(Object.hasOwn(selection,key))view[key]={...view[key],[week]:structuredClone(selection[key])};
    else if(Object.hasOwn(view[key]||{},week)){
      view[key]={...view[key]};
      delete view[key][week];
    }
  }
}

export function recoverCourseSelections(engine,journal){
  if(!Object.keys(journal).length)return;
  const current=engine.courseSelection(),before={...current},after={...current};
  let changed=false;
  for(const [week,entry]of Object.entries(journal)){
    if(equal(courseWeekSelection(current,week),entry.after))continue;
    applyCourseWeekSelection(before,week,entry.before);
    applyCourseWeekSelection(after,week,entry.after);
    changed=true;
  }
  if(changed)engine.editCourseSelection(before,after);
}
