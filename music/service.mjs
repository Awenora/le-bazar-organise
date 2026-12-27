import {albumOrder, collectMedia} from './model.mjs';
import {supabaseMusicStorage} from './storage.mjs';

export function musicService({client,household},{media=supabaseMusicStorage(client)}={}) {
  const rpc=async (name,args={})=>{
    const {data,error}=await client.schema('bazar').rpc('music_'+name,{p_household:household,...args});
    if(error)throw new Error(error.code==='40001'?'Cet album a changé sur un autre appareil. Exporte ton brouillon ou recharge la discothèque avant de réessayer.':
      error.code==='42501'?'Cette discothèque n’est plus accessible avec ce compte.':
      error.code==='PGRST202'?'La discothèque n’est pas encore configurée.':'Action impossible dans la discothèque. Vérifie la connexion et tes accès.',{cause:error});
    return data;
  };
  return {
    version(){return rpc('version');},
    async list(){const library=await rpc('library');return {...library,albums:albumOrder(library.albums),archived:library.albums.filter(a=>a.archived&&a.editable)};},
    upload:(...args)=>media.upload(...args),
    save(album){return rpc('save',{p_album:album});},
    url:(...args)=>media.url(...args),
    export(album){return {format:'bazar-musique-1',artist:'PhilD',albums:[album],media:collectMedia(album)};}
  };
}
