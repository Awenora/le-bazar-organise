import {createClient} from 'npm:@supabase/supabase-js@2.89.0';

const project=Deno.env.get('SUPABASE_URL')!;
const expectedProject='zzqjjvynglowmxzfqsje.supabase.co';
if(new URL(project).hostname!==expectedProject)throw new Error('Projet PhilD requis.');
const admin=createClient(project,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const bucket=admin.storage.from('musique-bazar');
const familyProject='https://udatfopdfghaonsaijcd.supabase.co';
const familyKey='sb_publishable_rOUj15buJKySDiIXA4-Wgg_a8W8k9xu';
const household='b7322f6b-7918-4e65-996f-ee041d9942ef';
const checked=new Map<string,number>();
const actions=new Set(['version','library','save','read','upload','thumbnail','thumbnail-upload']);
const privatePath=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}){3}\.(?:mp3|mp4|jpg|webp|png)$/;

async function isFamily(authorization:string|null){
  if(!authorization||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)||authorization.length>5000)return false;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(authorization));
  const key=Array.from(new Uint8Array(digest)).join(',');
  const now=Date.now();
  if((checked.get(key)||0)>now)return true;
  const headers={apikey:familyKey,Authorization:authorization,'Accept-Profile':'bazar'};
  // PostgREST validates the Bazar JWT and its existing households RLS checks membership.
  const [user,response]=await Promise.all([
    fetch(familyProject+'/auth/v1/user',{headers,signal:AbortSignal.timeout(6000)}),
    fetch(familyProject+'/rest/v1/households?select=id&id=eq.'+household,{headers,signal:AbortSignal.timeout(6000)})
  ]);
  if(!user.ok||!response.ok)return false;
  const [identity,rows]=await Promise.all([user.json(),response.json()]);
  if(!identity?.id||!Array.isArray(rows)||rows.length!==1||rows[0].id!==household)return false;
  const payload=authorization.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
  const expires=Number(JSON.parse(atob(payload)).exp)*1000;
  if(!Number.isFinite(expires)||expires<=now)return false;
  if(checked.size>=64)checked.delete(checked.keys().next().value!);
  checked.set(key,Math.min(expires,now+30000));
  return true;
}

Deno.serve(async request=>{
  const origin=request.headers.get('Origin');
  const cors={
    'Access-Control-Allow-Origin':origin||'https://awenora.github.io',
    'Access-Control-Allow-Headers':'authorization, apikey, content-type',
    'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin'
  };
  const send=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:cors});
  if(origin&&origin!=='https://awenora.github.io'&&!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(origin))return new Response(null,{status:403});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(request.method!=='POST')return send(405,{code:'METHOD'});
  try{
    if(!await isFamily(request.headers.get('Authorization')))return send(403,{code:'42501'});
    const text=await request.text();
    if(text.length>1000000)return send(413,{code:'TOO_LARGE'});
    let input;
    try{input=JSON.parse(text);}catch{return send(400,{code:'INVALID_JSON'});}
    if(!actions.has(input?.action))return send(400,{code:'ACTION'});
    const {action,path,album,download}=input;
    const wantsThumbnail=action==='thumbnail'||action==='thumbnail-upload';
    if(wantsThumbnail){
      if(typeof path!=='string'||!privatePath.test(path)||!/[.](jpg|png|webp)$/.test(path))return send(400,{code:'PATH'});
      const {data:allowed,error}=await admin.schema('bazar').rpc('music_family_gateway',{p_action:'read',p_album:null,p_path:path});
      if(error||allowed!==true)return send(403,{code:'42501'});
      // Derive the preview from an authorized, immutable original, never a path supplied by the caller.
      const thumbnail=path+'.cover-512.webp';
      if(action==='thumbnail'){
        const {data:signed}=await bucket.createSignedUrl(thumbnail,120);
        return send(200,{value:signed?.signedUrl||null});
      }
      if(typeof input.image!=='string'||input.image.length>350000)return send(400,{code:'THUMBNAIL'});
      let bytes;
      try{bytes=Uint8Array.from(atob(input.image),char=>char.charCodeAt(0));}
      catch{return send(400,{code:'THUMBNAIL'});}
      const decoder=new TextDecoder();
      if(bytes.length<20||bytes.length>256*1024||decoder.decode(bytes.slice(0,4))!=='RIFF'||decoder.decode(bytes.slice(8,12))!=='WEBP'){
        return send(400,{code:'THUMBNAIL'});
      }
      const {error:failure}=await bucket.upload(thumbnail,new Blob([bytes],{type:'image/webp'}),{contentType:'image/webp',cacheControl:'86400',upsert:false});
      if(failure&&String(failure.statusCode)!=='409')return send(503,{code:'THUMBNAIL'});
      return send(200,{value:true});
    }
    if((action==='read'||action==='upload')&&(typeof path!=='string'||!privatePath.test(path)))return send(400,{code:'PATH'});
    const {data,error}=await admin.schema('bazar').rpc('music_family_gateway',{p_action:action,p_album:album||null,p_path:path||null});
    if(error)return send(error.code==='42501'?403:error.code==='40001'?409:400,{code:error.code});
    if(action==='library')return send(200,{value:{...data,coverThumbnails:true}});
    if(action!=='read'&&action!=='upload')return send(200,{value:data});
    if(data!==true)return send(403,{code:'42501'});
    if(action==='read'){
      const {data:signed,error:failure}=await bucket.createSignedUrl(path,120,download===true?{download:true}:undefined);
      return failure||!signed?send(404,{code:'INACCESSIBLE'}):send(200,{value:signed.signedUrl});
    }
    const {data:signed,error:failure}=await bucket.createSignedUploadUrl(path,{upsert:false});
    return failure||!signed?send(409,{code:'UPLOAD'}):send(200,{value:signed.token});
  }catch{return send(503,{code:'UNAVAILABLE'});}
});
