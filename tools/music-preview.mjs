import {readFile,mkdir,writeFile,rename,stat,open,readdir,unlink} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomBytes,randomUUID,timingSafeEqual,createHash} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {flatten} from '../cloud/records.mjs';
import {id3,audioTitle,collectMedia,maximumBytes} from '../music/model.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.mp3':'audio/mpeg','.mp4':'video/mp4'};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const household='11111111-1111-4111-8111-111111111111';
const uid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',guest='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const seedAlbum='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const mediaPath=new RegExp('^'+household+'/([0-9a-f-]{36})/([0-9a-f-]{36})/([a-f0-9-]{36})\\.(jpg|webp|png|mp3|mp4)$');
const body=async(req,limit)=>{
  const chunks=[];let size=0;
  for await(const bytes of req){size+=bytes.length;if(size>limit)throw Error('Fichier trop volumineux');chunks.push(bytes);}
  return Buffer.concat(chunks);
};
const asJson=(res,code,value)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
const assignOrder=file=>audioTitle(file).order??Infinity;
const allowed=(album,user,editing=false)=>!!album&&(!editing||user===uid)&&(!album.archived||editing||user===uid)&&
  (!album.private||album.creator===user||album.access.includes(user));
function secureEqual(a,b){const left=Buffer.from(a||''),right=Buffer.from(b);return left.length===right.length&&timingSafeEqual(left,right);}

async function makeSeed(source,title){
  if(!source||!title)return {albums:[],assets:{}};
  const files=(await readdir(source)).filter(f=>/\.mp3$/i.test(f)).sort((a,b)=>assignOrder(a)-assignOrder(b));
  const assets={},album={id:seedAlbum,creator:uid,revision:1,order:1,title,release:'',private:true,access:[],cover:null,archived:false,tracks:[]};
  const link=ext=>household+'/'+album.id+'/'+uid+'/'+randomUUID()+'.'+ext;
  for(const name of files){
    const file=path.join(source,name),fd=await open(file),buffer=new Uint8Array(1024**2);
    try{await fd.read(buffer);}finally{await fd.close();}
    const tag=id3(buffer.buffer);
    if(!tag.title)continue;
    const audio=link('mp3');
    assets[audio]=file;
    album.tracks.push({id:randomUUID(),title:tag.title,audio,video:null,lyrics:'',duration:null});
  }
  for(const name of ['Jaquette Emily/Pochette devant.jpg','Folder.jpg']){
    const cover=path.join(source,name);
    if(await stat(cover).catch(()=>null)){album.cover=link('jpg');assets[album.cover]=cover;break;}
  }
  return {albums:[album],assets};
}

export async function preview({directory,source,backup,title,password,guestPassword}){
  await mkdir(directory,{recursive:true});
  const metadata=path.join(directory,'discotheque.json'),accounts=path.join(directory,'acces.txt');
  const media=path.join(directory,'media');await mkdir(media,{recursive:true});
  const restored=await readFile(metadata,'utf8').catch(()=>null);
  let library=restored?JSON.parse(restored):await makeSeed(source,title);
  const previousCodes=(await readFile(accounts,'utf8').catch(()=>'')).split(/\r?\n/).map(line=>line.split(' : ')[1]);
  password||=previousCodes[0]||randomBytes(18).toString('base64url');
  guestPassword||=previousCodes[1]||randomBytes(18).toString('base64url');
  const credentials='Propriétaire : '+password+'\nAutre membre : '+guestPassword+'\n';
  await writeFile(accounts,credentials);
  async function persist(value){const temp=metadata+'.'+randomUUID();await writeFile(temp,JSON.stringify(value));await rename(temp,metadata);}
  if(!restored)await persist(library);
  const raw=backup?JSON.parse((await readFile(backup,'utf8')).replace(/^\uFEFF/,'')):{};
  const rows=[...flatten(raw.partagee||raw)].map(([key,payload])=>({path:JSON.parse(key),payload,revision:1,deleted:false}));
  let writes=Promise.resolve();
  const sessions=new Map();
  function filePath(name){return library.assets[name]||path.join(media,name.replaceAll('/','_'));}
  function visibleVersion(user){
    const albums=library.albums.filter(a=>allowed(a,user)).map(a=>[a.id,a.revision]);
    return createHash('sha256').update(JSON.stringify([user===uid,albums])).digest('hex');
  }
  function visible(user){
    return {account:household+'/'+user,user,household,manage:user===uid,version:visibleVersion(user),
      members:user===uid?[{id:uid,label:'Propriétaire'},{id:guest,label:'Autre membre'}]:[],
      albums:library.albums.filter(a=>allowed(a,user)).map(a=>({...a,editable:allowed(a,user,true),access:user===uid?a.access:[]}))};
  }
  function selected(req){const token=/\bbazar_music_preview=([a-f0-9]+)/.exec(req.headers.cookie||'')?.[1];return sessions.get(token);}
  async function serve(req,res,pathname){
    const inside=req.socket.remoteAddress==='127.0.0.1'&&/^127\.0\.0\.1(?::\d+)?$/.test(req.headers.host||'');
    const origin=req.headers.origin;
    if(!inside||(origin&&origin!=='http://'+req.headers.host||req.headers['sec-fetch-site']==='cross-site'))return asJson(res,403,{error:'Accès local uniquement.'});
    res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; media-src 'self' blob:; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    const user=selected(req);
    if(pathname==='/preview/auth'&&req.method==='POST'){
      const input=JSON.parse(await body(req,4000));
      const person=secureEqual(input.password,password)?uid:secureEqual(input.password,guestPassword)?guest:null;
      if(!person)return asJson(res,401,{error:'Code incorrect.'});
      const token=randomBytes(32).toString('hex');sessions.set(token,person);
      res.setHeader('Set-Cookie','bazar_music_preview='+token+'; HttpOnly; SameSite=Strict; Path=/');
      return asJson(res,200,{user:person});
    }
    if(pathname==='/preview/boot.js'){
      // Existing layouts run against a read-only copy of family data. No cloud requests.
      const script=`
        (() => {
          const preview=async(path,options)=>{const response=await fetch('/preview/'+path,options);if(!response.ok){const problem=await response.json();throw new Error(problem.error||'Accès refusé.');}return response.json();};
          const session=(user)=>user?{user:{id:user},access_token:'local-preview'}:null;
          window.supabase={createClient:()=>({auth:{
            getSession:async()=>({data:{session:session((await preview('session')).user)}}),
            signInWithPassword:async ({password})=>{try{return {data:{session:session((await preview('auth',{method:'POST',body:JSON.stringify({password})})).user)}};}catch(error){return {error};}}
          }})};
          window.__BAZAR_CLOUD_TEST__={household:${JSON.stringify(household)},backend:{async read(previous){return previous===1?null:preview('records');},async media(){return [];},async commit(){return {accepted:true,records:[]};}}};
          if(new URLSearchParams(location.search).has('musique'))document.addEventListener('bazar:ready',()=>document.getElementById('musicNavigation')?.click(),{once:true});
          window.__BAZAR_MUSIC_PREVIEW__={
            version:()=>preview('version'),
            async list(){const {albumOrder}=await import('/music/model.mjs');const data=await preview('library');data.archived=data.albums.filter(a=>a.archived&&a.editable);data.albums=albumOrder(data.albums);return data;},
            async upload(path,file,progress){const response=await fetch('/preview/file/'+path,{method:'PUT',body:file});if(!response.ok)throw new Error((await response.json()).error);progress(file.size,file.size);},
            async save(album){return preview('library',{method:'POST',body:JSON.stringify(album)});},
            async thumbnailUrl(path){return (await preview('thumbnail/'+path+'?disponible=1'))?'/preview/thumbnail/'+path:null;},
            async storeThumbnail(path,blob){
              const response=await fetch('/preview/thumbnail/'+path,{method:'PUT',body:blob});
              if(!response.ok)throw Error('Miniature indisponible.');
            },
            async url(path,download=false){return '/preview/file/'+path+(download?'?download=1':'');},
            export(album){return {format:'bazar-musique-1',artist:album.artist||'PhilD',albums:[album]};}
          };
        })();
      `;
      res.writeHead(200,{'Content-Type':types['.js']});return res.end(script);
    }
    if(pathname==='/preview/session')return asJson(res,200,{user:user||null});
    if(pathname.startsWith('/preview/')){
      if(!user)return asJson(res,401,{error:'Connexion requise.'});
      if(pathname==='/preview/records')return asJson(res,200,rows);
      if(pathname==='/preview/version'&&req.method==='GET')return asJson(res,200,visibleVersion(user));
      if(pathname==='/preview/library'&&req.method==='GET')return asJson(res,200,visible(user));
      if(pathname==='/preview/library'&&req.method==='POST'){
        const input=JSON.parse(await body(req,1024**2));
        if(user!==uid)return asJson(res,403,{error:'Gestion non autorisée.'});
        const op=writes.then(async()=>{
          const old=library.albums.find(album=>album.id===input.id);
          if(old&&!allowed(old,user,true))return asJson(res,403,{error:'Album inaccessible.'});
          if(old?.lastWrite===input.mutation)return asJson(res,200,{id:old.id,revision:old.revision});
          if((old?.revision||0)!==input.revision)return asJson(res,409,{error:'Cet album a été modifié. Recharge la discothèque.'});
          if(!uuid.test(input.id)||!uuid.test(input.mutation)||!input.title?.trim()||!input.tracks?.length||input.tracks.length>250||
           input.tracks.some(t=>!uuid.test(t.id)||!t.title?.trim()||!t.audio)||!Array.isArray(input.access)||input.access.some(p=>![uid,guest].includes(p)))
            return asJson(res,400,{error:'Album incomplet.'});
          for(const name of collectMedia(input)){
            if(mediaPath.exec(name)?.[1]!==input.id||!await stat(filePath(name)).catch(()=>null))
              return asJson(res,400,{error:'Un média est introuvable.'});
          }
          const album={...input,creator:old?.creator||user,revision:input.revision+1,
            order:old?.order||Math.max(1,...library.albums.map(a=>a.order))+1,lastWrite:input.mutation};
          const next={...library,albums:[...library.albums.filter(a=>a.id!==album.id),album]};
          await persist(next);library=next;
          return asJson(res,200,{id:album.id,revision:album.revision});
        });
        writes=op.catch(()=>{});return await op;
      }
      if(pathname.startsWith('/preview/thumbnail/')){
        const name=pathname.slice('/preview/thumbnail/'.length),match=mediaPath.exec(name);
        const album=match&&library.albums.find(album=>album.id===match[1]);
        if(!allowed(album,user)||album.cover!==name)return asJson(res,404,{error:'Pochette introuvable.'});
        const target=path.join(media,name.replaceAll('/','_')+'.cover-512.webp');
        if(req.method==='PUT'){
          if(req.headers['content-type']!=='image/webp')return asJson(res,415,{error:'WebP requis.'});
          const bytes=await body(req,256*1024);
          if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')return asJson(res,415,{error:'WebP requis.'});
          await writeFile(target,bytes,{flag:'wx'}).catch(error=>{if(error.code!=='EEXIST')throw error;});
          return asJson(res,200,true);
        }
        const file=await stat(target).catch(()=>null);
        if(new URL(req.url,'http://127.0.0.1').searchParams.has('disponible'))return asJson(res,200,!!file);
        if(!file)return asJson(res,404,{error:'Miniature introuvable.'});
        res.writeHead(200,{'Content-Type':'image/webp','Content-Length':file.size});
        return createReadStream(target).pipe(res);
      }
      if(pathname.startsWith('/preview/file/')){
        const name=pathname.slice('/preview/file/'.length),match=mediaPath.exec(name);
        if(!match)return asJson(res,404,{error:'Média introuvable.'});
        const [,albumId,uploader,,ext]=match,album=library.albums.find(a=>a.id===albumId);
        if(req.method==='PUT'){
          if(user!==uid||uploader!==user||album&&!allowed(album,user,true))return asJson(res,403,{error:'Envoi non autorisé.'});
          const target=filePath(name),staged=target+'.'+randomUUID()+'.part';
          if(await stat(target).catch(()=>null)){req.resume();return asJson(res,200,{stored:true});}
          const sizeLimit=maximumBytes[ext==='mp3'?'audio':ext==='mp4'?'video':'cover'];
          if(req.headers['content-type']!==types['.'+ext]||Number(req.headers['content-length'])>sizeLimit)return asJson(res,415,{error:'Format ou taille du fichier non acceptés.'});
          try{
            let size=0;
            const limiter=new Transform({transform(chunk,_,done){size+=chunk.length;done(size>sizeLimit?Error('Fichier trop volumineux'):null,chunk);}});
            await pipeline(req,limiter,createWriteStream(staged,{flags:'wx'}));
            if(!size)throw Error('Fichier vide.');
            await rename(staged,target);return asJson(res,200,{stored:true});
          }finally{await unlink(staged).catch(()=>{});}
        }
        if(!['GET','HEAD'].includes(req.method)||!allowed(album,user)||!collectMedia(album).includes(name))return asJson(res,404,{error:'Média introuvable.'});
        const file=filePath(name),{size}=await stat(file),range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
        const start=range?Number(range[1]):0,end=range&&range[2]?Math.min(Number(range[2]),size-1):size-1;
        if(start>=size||start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end();}
        const download=new URL(req.url,'http://127.0.0.1').searchParams.has('download');
        res.writeHead(range?206:200,{'Content-Type':types['.'+ext],'Accept-Ranges':'bytes','Content-Length':end-start+1,
          ...(download?{'Content-Disposition':'attachment; filename="'+name.split('/').at(-1)+'"'}:{}),
          ...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})});
        if(req.method==='HEAD')return res.end();
        createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res);
        return;
      }
      return asJson(res,404,{error:'Adresse inconnue.'});
    }
    const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(path.resolve(root)+path.sep)||!/^\/(?:[\w-]+(?:\.[\w-]+)?|(?:music|assets|cloud|vendor)\/[^.][^?]+)$/.test(pathname==='/'?'/index.html':pathname)||
      file.split(path.sep).some(segment=>segment.startsWith('.'))||!types[path.extname(file)])return asJson(res,404,{error:'Adresse inconnue.'});
    let data=await readFile(file);
    if(file.endsWith('index.html'))data=data.toString().replace('<script type="module" src="cloud/bootstrap','<script src="/preview/boot.js"></script><script type="module" src="cloud/bootstrap');
    res.writeHead(200,{'Content-Type':types[path.extname(file)]});return res.end(data);
  }
  return createServer((req,res)=>{
    void Promise.resolve().then(()=>serve(req,res,decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname))).catch(()=>{if(!res.headersSent)asJson(res,404,{error:'Action indisponible.'});else res.destroy();});
  });
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [directory,source,backup,port='4194',title]=process.argv.slice(2);
  if(!directory)throw Error('Indique un dossier local hors dépôt pour l’aperçu.');
  const server=await preview({directory,source,backup,title});
  server.listen(Number(port),'127.0.0.1',()=>console.log('Aperçu local · http://127.0.0.1:'+port+' · codes dans '+path.join(directory,'acces.txt')));
}
