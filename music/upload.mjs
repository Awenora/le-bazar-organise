const chunkBytes=6*1024**2;
const protocol='1.0.0';

export async function uploadMedia({endpoint,key,token,path,file,state,progress,checkpoint,bucketName='musique-bazar',request=fetch}){
  const headers={'Tus-Resumable':protocol,'Authorization':'Bearer '+token,'apikey':key};
  const base=new URL(endpoint);
  function checkedLocation(raw){
    const address=new URL(raw,base);
    if(address.origin!==base.origin||!address.pathname.startsWith(base.pathname+'/')||address.username||address.password)
      throw new Error('Adresse de reprise inattendue.');
    return address.href;
  }
  let url=state.url?checkedLocation(state.url):null,offset=0;
  if(url){
    const response=await request(url,{method:'HEAD',headers});
    if(response.ok){
      offset=Number(response.headers.get('Upload-Offset'));
      if(!Number.isInteger(offset)||offset<0||offset>file.size||Number(response.headers.get('Upload-Length'))!==file.size)
        throw new Error('Le transfert sauvegardé ne correspond pas au fichier.');
    }else if(response.status===404||response.status===410)url=null;
    else throw new Error('Impossible de reprendre le transfert ('+response.status+').');
  }
  if(!url){
    const metadata={bucketName,objectName:path,contentType:file.type,cacheControl:'0'};
    const response=await request(endpoint,{method:'POST',headers:{...headers,'Upload-Length':String(file.size),
      'Upload-Metadata':Object.entries(metadata).map(([name,value])=>name+' '+btoa(value)).join(',')}});
    if(response.status===409)return;
    const location=response.headers.get('Location');
    if(!response.ok||!location)throw new Error('Transfert refusé ('+response.status+').');
    url=checkedLocation(location);
    state.url=url;
    await checkpoint();
  }
  progress(offset,file.size);
  while(offset<file.size){
    const end=Math.min(offset+chunkBytes,file.size);
    const response=await request(url,{method:'PATCH',headers:{...headers,'Content-Type':'application/offset+octet-stream','Upload-Offset':String(offset)},
      body:file.slice(offset,end)});
    if(response.status===409&&end===file.size){
      const error=await response.text();
      if(/resource already exists|duplicate/i.test(error))return;
    }
    if(!response.ok||Number(response.headers.get('Upload-Offset'))!==end)
      throw new Error('Transfert interrompu ('+response.status+').');
    offset=end;progress(offset,file.size);
  }
}
