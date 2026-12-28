import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {PGlite}=await import(pathToFileURL(resolve(process.argv[2])).href);
const db=new PGlite();
const ids={
 h:'11111111-1111-4111-8111-111111111111',
 owner:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 member:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
 outsider:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
 album:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
 track:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
};
const prefix=ids.h+'/'+ids.album+'/'+ids.owner+'/';
const audio=prefix+'11111111-1111-4111-8111-111111111111.mp3',video=prefix+'22222222-2222-4222-8222-222222222222.mp4';
const cover=prefix+'33333333-3333-4333-8333-333333333333.jpg';
try{
 await db.exec(`
   create schema auth; create schema bazar; create schema storage;
   create role anon; create role authenticated;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$
     select nullif(current_setting('app.mock_user',true),'')::uuid
   $$;
   create table bazar.family_access(household_id uuid,auth_user_id uuid);
   create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(bucket_id text references storage.buckets(id),name text,primary key(bucket_id,name));
   alter table storage.objects enable row level security;
   grant usage on schema bazar,storage to authenticated,anon;
   grant select,insert,update,delete on storage.objects to authenticated,anon;
   create policy unrelated_open on storage.objects for all to public using(true) with check(true);
   insert into auth.users values ('${ids.owner}'),('${ids.member}'),('${ids.outsider}');
   insert into bazar.family_access values ('${ids.h}','${ids.owner}'),('${ids.h}','${ids.member}');
 `);
 await db.exec(await readFile(new URL('../supabase/music.sql',import.meta.url),'utf8'));
 await db.query('insert into bazar.music_accounts values ($1,$2,$3,true),($1,$4,$5,false)',[ids.h,ids.owner,'Propriétaire',ids.member,'Membre']);
 assert.equal((await db.query("select public from storage.buckets where id='musique-bazar'")).rows[0].public,false);
 async function login(user,role='authenticated'){await db.exec('reset role');await db.query("select set_config('app.mock_user',$1,false)",[user||'']);await db.exec('set role '+role);}
 const save=async album=>(await db.query('select bazar.music_save($1,$2) as data',[ids.h,JSON.stringify(album)])).rows[0].data;
 const library=async()=>(await db.query('select bazar.music_library($1) as data',[ids.h])).rows[0].data.albums;
 const revision=async()=>(await db.query('select bazar.music_version($1) as data',[ids.h])).rows[0].data;
 const insert=async name=>db.query("insert into storage.objects values ('musique-bazar',$1)",[name]);
 const visible=async()=>(await db.query("select name from storage.objects where bucket_id='musique-bazar' order by name")).rows.map(x=>x.name);
 const mutation='44444444-4444-4444-8444-444444444444';
 let album={id:ids.album,revision:0,mutation,title:'Album privé',private:true,access:[],cover,tracks:[{id:ids.track,title:'Titre',duration:3,audio,video:null,lyrics:'é\n'}]};
 await login(ids.member);const emptyRevision=await revision();
 await login(ids.owner);
 await assert.rejects(save(album),/incomplet|introuvable/);
 await insert(audio);await insert(cover);
 assert.deepEqual(await visible(),[]);
 assert.equal((await save(album)).revision,1);
 assert.equal((await save(album)).revision,1);
 await db.exec('reset role');
 await db.exec(await readFile(new URL('../supabase/music-release-format.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/music-artists.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../supabase/music-youtube.sql',import.meta.url),'utf8'));
 await login(ids.owner);
 const first=(await library())[0];
 assert.equal(first.artist,'PhilD');
 assert.equal(first.tracks[0].youtubeId,null);
 assert.equal(first.format,null);
 assert.equal(first.tracks[0].lyrics,'é\n');
 assert.equal(first.cover,cover);
 assert.deepEqual(await visible(),[audio,cover]);
 await db.query("delete from storage.objects where name=$1",[audio]);
 assert.deepEqual(await visible(),[audio,cover]);
 await login(null,'anon');assert.deepEqual(await visible(),[]);await assert.rejects(library());
 await login(ids.outsider);assert.deepEqual(await visible(),[]);await assert.rejects(library());await assert.rejects(revision());
 await login(ids.member);assert.deepEqual(await visible(),[]);assert.deepEqual(await library(),[]);assert.equal(await revision(),emptyRevision);
 await assert.rejects(insert(video));await assert.rejects(save(album));
 await login(ids.owner);
 await assert.rejects(save({...album,mutation:'55555555-5555-4555-8555-555555555555'}),/Version périmée/);
 await assert.rejects(save({...album,revision:1,mutation:'55555555-5555-4555-8555-555555555555',access:[ids.outsider]}),/hors du foyer/);
 await insert(video);
 await assert.rejects(save({...album,revision:1,mutation:'55555555-5555-4555-8555-555555555555',format:'unknown'}),/check constraint/);
 album={...album,format:'single',artist:'  GG   Studio  ',revision:1,mutation:'55555555-5555-4555-8555-555555555555',access:[ids.member],tracks:[{...album.tracks[0],video,youtubeId:'fakeclip123'}]};
 assert.equal((await save(album)).revision,2);
 assert.equal((await library())[0].order,first.order);
 assert.equal((await library())[0].format,'single');
 assert.equal((await library())[0].artist,'GG Studio');
 assert.equal((await library())[0].tracks[0].youtubeId,'fakeclip123');
 await login(ids.member);assert.deepEqual(await visible(),[audio,video,cover]);assert.equal((await library())[0].tracks[0].video,video);assert.notEqual(await revision(),emptyRevision);
 await login(ids.owner);
 delete album.format; // Older browsers omit these metadata fields.
 delete album.artist;
 delete album.tracks[0].youtubeId;
 await save({...album,revision:2,mutation:'66666666-6666-4666-8666-666666666666',access:[],tracks:[{...album.tracks[0],video:null}]});
 assert.deepEqual(await visible(),[audio,cover]);
 assert.equal((await library())[0].format,'single');
 assert.equal((await library())[0].artist,'GG Studio');
 assert.equal((await library())[0].tracks[0].youtubeId,'fakeclip123');
 await save({...album,revision:3,mutation:'77777777-7777-4777-8777-777777777777',access:[],tracks:[{...album.tracks[0],video:null,youtubeId:null}]});
 assert.equal((await library())[0].tracks[0].youtubeId,null);
 await login(ids.member);assert.deepEqual(await visible(),[]);assert.deepEqual(await library(),[]);assert.equal(await revision(),emptyRevision);
 console.log('Migration PostgreSQL, isolation malgré une règle Storage permissive, import atomique, ajout/retrait de clip et droits vérifiés.');
}finally{await db.close();}
