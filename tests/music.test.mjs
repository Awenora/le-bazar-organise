import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {preview} from '../tools/music-preview.mjs';
import {albumOrder,audioTitle,nextTrack,mimeFor,id3} from '../music/model.mjs';

test('ordre du catalogue, navigation de lecture et préparation des MP3',()=>{
  assert.deepEqual(albumOrder([{order:2,archived:true},{order:1},{order:4},{order:3}]).map(a=>a.order),[4,3,1]);
  const tracks=[{id:'one'},{id:'two'}];
  assert.equal(nextTrack(tracks,'two',1,false,false),null);
  assert.equal(nextTrack(tracks,'two',1,false,true).id,'one');
  assert.equal(nextTrack(tracks,'one',1,true,false,()=>0).id,'two');
  assert.deepEqual(audioTitle('03 - Démo.mp3'),{order:3,suggestion:'Démo'});
  assert.equal(mimeFor({name:'03.mp3',size:4},'audio'),'audio/mpeg');
  assert.throws(()=>mimeFor({name:'02.zip',size:4},'audio'));
  const name=Buffer.from([3,...Buffer.from('Démo')]);
  const frame=Buffer.alloc(10);frame.write('TIT2',0);frame.writeUInt32BE(name.length,4);
  const buffer=Buffer.concat([Buffer.from([73,68,51,3,0,0,0,0,0,10+name.length]),frame,name]);
  assert.equal(id3(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength)).title,'Démo');
});

test('imports atomiques, reprises et permissions des médias dans l’aperçu local',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'bazar-musique-test-'));
  const server=await preview({directory:dir,password:'owner',guestPassword:'listener'});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port+'/preview/';
  async function login(password){
    const response=await fetch(base+'auth',{method:'POST',body:JSON.stringify({password})});
    assert.equal(response.status,200);
    const cookie=response.headers.get('set-cookie').split(';')[0];
    return (route,options={})=>fetch(base+route,{...options,headers:{Cookie:cookie,...options.headers}});
  }
  const owner=await login('owner'),listener=await login('listener');
  const library=await (await owner('library')).json();
  const id=randomUUID(),folder=library.household+'/'+id+'/'+library.user+'/';
  const audio=folder+randomUUID()+'.mp3',video=folder+randomUUID()+'.mp4';
  const track={id:randomUUID(),title:'Test',audio,video:null,lyrics:'Test\nDeuxième ligne',duration:2};
  let album={id,mutation:randomUUID(),revision:0,private:true,access:[],title:'Essai',tracks:[track]};
  const save=(value,caller=owner)=>caller('library',{method:'POST',body:JSON.stringify(value)});
  const upload=(name,type,caller=owner)=>caller('file/'+name,{method:'PUT',body:Buffer.from([1,2,3]),headers:{'Content-Type':type}});
  assert.equal((await save(album)).status,400);
  assert.equal((await upload(audio,'audio/mpeg',listener)).status,403);
  assert.equal((await upload(audio,'audio/mpeg')).status,200);
  assert.equal((await upload(audio,'audio/mpeg')).status,200);
  assert.equal((await owner('file/'+audio)).status,404);
  assert.equal((await save(album)).status,200);
  assert.equal((await save(album)).status,200);
  assert.equal((await save({...album,mutation:randomUUID()})).status,409);
  assert.equal((await save(album,listener)).status,403);
  assert.equal((await fetch(base+'file/'+audio)).status,401);
  assert.deepEqual((await (await listener('library')).json()).albums,[]);
  assert.equal((await listener('file/'+audio)).status,404);
  const partial=await owner('file/'+audio,{headers:{Range:'bytes=1-'}});
  assert.equal(partial.status,206);
  assert.deepEqual([...new Uint8Array(await partial.arrayBuffer())],[2,3]);
  const initial=(await (await owner('library')).json()).albums[0];
  assert.equal(initial.revision,1);
  assert.equal((await save({...album,mutation:randomUUID(),revision:1,tracks:[{...track,video}]})).status,400);
  assert.equal((await owner('file/'+audio)).status,200);
  assert.equal((await upload(video,'video/mp4')).status,200);
  album={...album,mutation:randomUUID(),revision:1,access:[library.members[1].id],tracks:[{...track,video}]};
  assert.equal((await save(album)).status,200);
  assert.equal((await listener('file/'+video)).status,200);
  assert.equal((await save({...album,mutation:randomUUID(),revision:2,access:[],tracks:[track]})).status,200);
  assert.equal((await owner('file/'+video)).status,404);
  assert.equal((await listener('file/'+audio)).status,404);
  const stored=JSON.parse(await readFile(path.join(dir,'discotheque.json'),'utf8')).albums[0];
  assert.equal(stored.order,initial.order);
  assert.equal(stored.tracks[0].lyrics,track.lyrics);
});

test('un MP3 interrompu reprend au dernier fragment confirmé sans renvoyer le début',async()=>{
  const {uploadMedia}=await import('../music/upload.mjs');
  const chunk=6*1024**2,file=new Blob([new Uint8Array(chunk+4)],{type:'audio/mpeg'});
  const endpoint='https://storage.example/storage/v1/upload/resumable',path='household/album/user/file.mp3';
  const state={},progress=[],transfers=[];
  let create=0,offset=0,stop=true;
  const request=async(url,{method,headers,body})=>{
    if(method==='POST'){
      create++;
      assert.equal(headers['Upload-Length'],String(file.size));
      return new Response(null,{status:201,headers:{Location:endpoint+'/test-upload'}});
    }
    assert.equal(url,endpoint+'/test-upload');
    if(method==='HEAD')return new Response(null,{headers:{'Upload-Offset':String(offset),'Upload-Length':String(file.size)}});
    assert.equal(Number(headers['Upload-Offset']),offset);
    if(stop&&offset===chunk){stop=false;throw new Error('point de coupure');}
    transfers.push(body.size);offset+=body.size;
    return new Response(null,{status:204,headers:{'Upload-Offset':String(offset)}});
  };
  const upload=()=>uploadMedia({endpoint,path,key:'test-key',token:'test-token',file,state,request,checkpoint:async()=>{},
    progress:n=>progress.push(n)});
  await assert.rejects(upload(),/point de coupure/);
  assert.equal(state.url,endpoint+'/test-upload');
  await upload();
  assert.equal(create,1);
  assert.deepEqual(transfers,[chunk,4]);
  assert.deepEqual(progress,[0,chunk,chunk,chunk+4]);
});

test('la synchronisation recharge uniquement les versions accessibles qui changent',async()=>{
  const {libraryMonitor}=await import('../music/sync.mjs');
  let revision='a',allowed=true,fail=true,requests=0;
  const refreshed=[],errors=[];
  const monitor=libraryMonitor({
    version:async()=>{requests++;return revision;},
    refresh:async next=>{refreshed.push(next);if(fail)throw Error('interruption');monitor.accept(next);},
    isRelevant:()=>allowed,interval:10000,onError:error=>errors.push(error.message)
  });
  monitor.start();
  try{
    monitor.accept('a');
    await monitor.check();
    assert.deepEqual(refreshed,[]);
    revision='b';
    await Promise.all([monitor.check(),monitor.check()]);
    assert.equal(requests,2);
    assert.deepEqual(errors,['interruption']);
    fail=false;
    await monitor.check();
    await monitor.check();
    assert.deepEqual(refreshed,['b','b']);
    allowed=false;
    revision='c';
    await monitor.check();
    assert.equal(requests,4);
  }finally{monitor.stop();}
});

test('le catalogue Musique peut conserver ses références en changeant de stockage',async()=>{
  const {connectPhilD}=await import('../music/cloud.mjs');
  const sent=[],ref='foyer/album/personne/fichier.mp3';
  const client={auth:{getSession:async()=>({data:{session:{access_token:'session-fictive'}}})}};
  const {service}=connectPhilD(client,{request:async(url,request)=>{
    if(request.method==='PUT'){
      sent.push(['transfert',new URL(url).pathname.split('/').slice(-4).join('/')]);
      return new Response(null,{status:200});
    }
    const body=JSON.parse(request.body);
    sent.push(body);
    const value=body.action==='upload'?'signature-fictive':body.action==='read'?'https://storage.example/object':true;
    return new Response(JSON.stringify({value}),{status:200});
  }});
  await service.upload(ref,new Blob(['fixture'],{type:'audio/mpeg'}),()=>{});
  assert.equal(await service.url(ref,true),'https://storage.example/object');
  await service.save({id:'album',tracks:[{audio:ref}]});
  assert.deepEqual(sent,[
    {action:'upload',path:ref},['transfert',ref],{action:'read',path:ref,download:true},
    {action:'save',album:{id:'album',tracks:[{audio:ref}]}}
  ]);
});

test('PhilD réutilise le jeton du Bazar et refuse une session absente avant tout appel distant',async()=>{
  const {connectPhilD}=await import('../music/cloud.mjs');
  let session=null;
  const calls=[];
  const {service}=connectPhilD({auth:{getSession:async()=>({data:{session}})}},{request:async(url,options)=>{
    calls.push({url,authorization:options.headers.Authorization,action:JSON.parse(options.body).action});
    return new Response(JSON.stringify({value:{albums:[]}}),{status:200});
  }});
  await assert.rejects(service.list(),/Reconnecte-toi au Bazar/);
  assert.deepEqual(calls,[]);
  session={access_token:'session-du-bazar-fictive'};
  assert.equal((await service.list()).sharedHousehold,true);
  assert.deepEqual(calls,[{url:'https://zzqjjvynglowmxzfqsje.supabase.co/functions/v1/phild-famille',authorization:'Bearer session-du-bazar-fictive',action:'library'}]);
});

test('les liens YouTube sont ramenes a un identifiant video et les autres origines sont refusees',async()=>{
 const {youtubeId,youtubeLink}=await import('../music/youtube.mjs');
 const id='fakeclip123';
 for(const url of [
  'https://www.youtube.com/watch?v='+id+'&t=15',
  'https://youtu.be/'+id+'?si=partage',
  'https://m.youtube.com/shorts/'+id+'?share=1',
  'https://www.youtube.com/live/'+id,
  'https://www.youtube-nocookie.com/embed/'+id
 ])assert.equal(youtubeId(url),id);
 for(const url of [
  'https://www.youtube.com.evil.example/watch?v='+id,
  'https://www.youtube.com@evil.example/watch?v='+id,
  'https://www.youtube.com/playlist?list='+id,
  'https://youtu.be/'+id+'/extra',
  'javascript:alert(1)'
 ])assert.equal(youtubeId(url),null);
 assert.equal(youtubeLink(id),'https://www.youtube.com/watch?v='+id);
 assert.equal(youtubeLink(null),'');
});
