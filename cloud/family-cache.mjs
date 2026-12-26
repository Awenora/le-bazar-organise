import {encodeCache,decodeCache} from './cache-codec.mjs?v=perf-cache';
import {equal} from './records.mjs?v=synchronisation-comparaison-1';

const rowIndexes=rows=>new Map(rows.map((row,index)=>[JSON.stringify(row.path),index]));
function wantedEntry(rows,indexes,entry){
  const index=indexes.get(entry[0]),row=rows[index];
  return row&&!row.deleted&&equal(row.payload,entry[1])?index:entry;
}
const compactState=(state,want)=>JSON.stringify({...state,want,wantReferences:1});

// In the durable cache, unchanged pending-view values point to confirmed rows.
export function encodeFamilyCache(raw,{compress=true}={}){
  const state=JSON.parse(raw);
  if(!Array.isArray(state.rows)||!Array.isArray(state.want))return compress?encodeCache(raw):raw;
  const indexes=rowIndexes(state.rows);
  const compact=compactState(state,state.want.map(entry=>wantedEntry(state.rows,indexes,entry)));
  return compress?encodeCache(compact):compact;
}
export function createStockCacheEncoder(){
  let rows,indexes,entries;
  return state=>{
    // Engine edits replace entries and replace the rows array on a remote revision.
    if(rows!==state.rows){
      rows=state.rows;
      indexes=rowIndexes(rows);
      entries=new WeakMap();
    }
    const want=state.want.map(entry=>{
      if(!entries.has(entry))entries.set(entry,wantedEntry(rows,indexes,entry));
      return entries.get(entry);
    });
    return compactState(state,want);
  };
}
export function decodeFamilyCache(raw){
  const text=decodeCache(raw);
  if(!text)return text;
  const state=JSON.parse(text);
  if(state.wantReferences!==1)return text;
  state.want=state.want.map(entry=>{
    if(Array.isArray(entry))return entry;
    const row=state.rows[entry];
    if(!Number.isInteger(entry)||!row||row.deleted)throw Error('Référence du cache familial invalide.');
    return [JSON.stringify(row.path),row.payload];
  });
  delete state.wantReferences;
  return JSON.stringify(state);
}
