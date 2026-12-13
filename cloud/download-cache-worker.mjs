import {encodeCache} from './cache-codec.mjs?v=perf-cache';

self.onmessage=({data})=>{
  try{self.postMessage({packed:encodeCache(JSON.stringify(data))});}
  catch(error){self.postMessage({error:error.message});}
};
