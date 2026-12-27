import {uploadMedia} from './upload.mjs';

export function supabaseMusicStorage(client,{bucketName='musique-bazar'}={}){
  const bucket=client.storage.from(bucketName);
  return {
    async upload(path,file,progress,state,checkpoint){
      const session=(await client.auth.getSession()).data.session;
      if(!session)throw new Error('Reconnecte-toi pour reprendre le transfert.');
      const storage=new URL(client.storageUrl);
      if(storage.hostname.endsWith('.supabase.co'))storage.hostname=storage.hostname.replace('.supabase.co','.storage.supabase.co');
      await uploadMedia({endpoint:storage.href.replace(/\/$/,'')+'/upload/resumable',bucketName,key:client.supabaseKey,
        token:session.access_token,path,file,state,progress,checkpoint});
    },
    async url(path,download=false){
      if(!path)return '';
      // Signed URLs stay in memory and expire. The bucket remains private.
      const {data,error}=await bucket.createSignedUrl(path,120,download?{download:true}:undefined);
      if(error)throw new Error('Ce fichier est inaccessible.');
      return data.signedUrl;
    }
  };
}
