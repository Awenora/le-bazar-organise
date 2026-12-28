-- Apply after music-artists.sql, only to the independent PhilD database.
begin;
set local lock_timeout = '4s';

alter table bazar.music_tracks
 add column if not exists youtube_id text
 check (youtube_id ~ '^[A-Za-z0-9_-]{11}$');

do $migration$
declare
 library_sql text:=pg_get_functiondef('bazar.music_library(uuid)'::regprocedure);
 save_sql text:=pg_get_functiondef('bazar.music_save(uuid,jsonb)'::regprocedure);
begin
 if position('t.youtube_id' in library_sql)=0 then
   if position($old$'lyrics',t.lyrics$old$ in library_sql)=0 then
     raise exception 'Unexpected music_library definition';
   end if;
   execute replace(library_sql,$old$'lyrics',t.lyrics$old$,$new$'lyrics',t.lyrics,'youtubeId',t.youtube_id$new$);
 end if;
 if position('youtube_id' in save_sql)=0 then
   if position(' existing_artist text;' in save_sql)=0
      or position(' delete from bazar.music_tracks where album_id=target;' in save_sql)=0
      or position('title,audio,video,duration,lyrics)' in save_sql)=0
      or position($old$coalesce(t.value->>'lyrics','')$old$ in save_sql)=0 then
     raise exception 'Unexpected music_save definition';
   end if;
   -- The existing atomic replacement keeps links when older clients omit the field.
   save_sql:=replace(save_sql,' existing_artist text;',E' existing_artist text;\n saved_youtube jsonb;');
   save_sql:=replace(save_sql,' delete from bazar.music_tracks where album_id=target;',
     E' select jsonb_object_agg(id::text,youtube_id) into saved_youtube from bazar.music_tracks where album_id=target;\n delete from bazar.music_tracks where album_id=target;');
   save_sql:=replace(save_sql,'title,audio,video,duration,lyrics)','title,audio,video,duration,lyrics,youtube_id)');
   execute replace(save_sql,$old$coalesce(t.value->>'lyrics','')$old$,
     $new$coalesce(t.value->>'lyrics',''),
     case when t.value?'youtubeId' then nullif(t.value->>'youtubeId','') else saved_youtube->>(t.value->>'id') end$new$);
 end if;
end
$migration$;

commit;
