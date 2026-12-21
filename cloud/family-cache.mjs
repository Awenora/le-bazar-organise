import {encodeCache,decodeCache} from './cache-codec.mjs?v=perf-cache';
import {equal} from './records.mjs?v=synchronisation-comparaison-1';

// In the durable cache, unchanged pending-view values point to confirmed rows.
export function encodeFamilyCache(raw,{compress=true}={}){
  const state=JSON.parse(raw);
  if(!Array.isArray(state.rows)||!Array.isArray(state.want))return compress?encodeCache(raw):raw;
  const byPath=new Map(state.rows.map((row,index)=>[JSON.stringify(row.path),index]));
  const wanted=state.want.map(([path,value])=>{
    const index=byPath.get(path),row=state.rows[index];
    return row&&!row.deleted&&equal(row.payload,value)?index:[path,value];
  });
  const compact=JSON.stringify({...state,want:wanted,wantReferences:1});
  return compress?encodeCache(compact):compact;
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
