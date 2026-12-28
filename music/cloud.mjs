import {albumOrder,artistName,collectMedia} from './model.mjs?v=3';

const project='https://zzqjjvynglowmxzfqsje.supabase.co';
const key='sb_publishable_OfMDbiWlHgMnKfGJKJrjKg_IY-_aYuk';

export function connectPhilD(bazarClient,{request=fetch}={}){
  let sharedThumbnails=false;
  async function call(action,details={}){
    const session=(await bazarClient.auth.getSession()).data.session;
    if(!session)throw new Error('Reconnecte-toi au Bazar pour ouvrir Musique.',{cause:{code:'42501'}});
    const response=await request(project+'/functions/v1/phild-famille',{
      method:'POST',headers:{apikey:key,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
      body:JSON.stringify({action,...details})
    });
    let body;
    try{body=await response.json();}catch{}
    if(!response.ok||!body||!Object.hasOwn(body,'value')){
      const code=body?.code||(response.status===403?'42501':'UNAVAILABLE');
      throw new Error(code==='42501'?'Cette discothèque est réservée au foyer du Bazar.':
        code==='40001'?'Cet album a changé sur un autre appareil. Ton brouillon est conservé.':
        'La discothèque est indisponible. Réessaie dans un instant.',{cause:{code}});
    }
    return body.value;
  }
  return {
    service:{
      version:()=>call('version'),
      async list(){
        const library=await call('library');
        sharedThumbnails=library.coverThumbnails===true;
        return {...library,albums:albumOrder(library.albums),archived:library.albums.filter(a=>a.archived&&a.editable),sharedHousehold:true};
      },
      async upload(path,file,progress){
        const signature=await call('upload',{path});
        const object=path.split('/').map(encodeURIComponent).join('/');
        const url=project+'/storage/v1/object/upload/sign/musique-bazar/'+object+'?token='+encodeURIComponent(signature);
        const response=await request(url,{method:'PUT',body:file,headers:{'Content-Type':file.type,'x-upsert':'false'}});
        if(!response.ok&&response.status!==409)throw new Error('Transfert interrompu. Tu peux reprendre l’import.');
        progress(file.size,file.size);
      },
      save:album=>call('save',{album}),
      thumbnailUrl:path=>sharedThumbnails?call('thumbnail',{path}):Promise.resolve(null),
      async storeThumbnail(path,blob){
        if(!sharedThumbnails)return;
        const image=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(',')[1]);
          reader.onerror=()=>reject(reader.error);
          reader.readAsDataURL(blob);
        });
        await call('thumbnail-upload',{path,image});
      },
      url:(path,download)=>path?call('read',{path,download}):Promise.resolve(''),
      export(album){return {format:'bazar-musique-1',artist:artistName(album),albums:[album],media:collectMedia(album)};}
    }
  };
}
