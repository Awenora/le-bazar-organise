import {encodeCache} from './cache-codec.mjs?v=perf-cache';
import {encodeFamilyCache} from './family-cache.mjs';

self.onmessage=({data})=>{
  try{self.postMessage({packed:(data.compact?encodeFamilyCache:encodeCache)(JSON.stringify(data.state))});}
  catch(error){self.postMessage({error:error.message});}
};
