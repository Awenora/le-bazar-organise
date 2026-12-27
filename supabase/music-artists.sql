-- Apply after music-release-format.sql, on PhilD only.
begin;
set local lock_timeout = '4s';

alter table bazar.music_albums
 add column if not exists artist text not null default 'PhilD'
 check (char_length(btrim(artist)) between 1 and 80);

create or replace function bazar.music_library(p_household uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not bazar.music_member(p_household,auth.uid()) then
  raise exception 'Foyer inaccessible' using errcode='42501';
 end if;
 return jsonb_build_object(
   'account',p_household::text||'/'||auth.uid()::text,'household',p_household,'user',auth.uid(),
   'manage',bazar.music_manager(p_household),'version',bazar.music_version(p_household),
   'members',case when bazar.music_manager(p_household) then coalesce((
     select jsonb_agg(jsonb_build_object('id',m.user_id,'label',m.label) order by m.label)
     from bazar.music_accounts m where m.household_id=p_household and bazar.music_member(p_household,m.user_id)
   ),'[]') else '[]' end,
   'albums',coalesce((
     select jsonb_agg(jsonb_build_object(
       'id',a.id,'title',a.title,'release',a.released,'format',a.release_format,'artist',a.artist,'private',a.private,
       'order',a.sort_order,'revision',a.revision,'cover',a.cover,'archived',a.archived,
       'editable',bazar.music_editable(a),
       'access',case when bazar.music_editable(a) then to_jsonb(a.access_list) else '[]' end,
       'tracks',coalesce((select jsonb_agg(jsonb_build_object(
         'id',t.id,'title',t.title,'audio',t.audio,'video',t.video,'duration',t.duration,'lyrics',t.lyrics
       ) order by t.track_order) from bazar.music_tracks t where t.album_id=a.id),'[]')
     ) order by a.sort_order desc)
     from bazar.music_albums a where a.household_id=p_household and bazar.music_visible(a)
       and (not a.archived or bazar.music_editable(a))
   ),'[]')
 );
end
$$;

create or replace function bazar.music_save(p_household uuid,p_album jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 target uuid:=(p_album->>'id')::uuid;
 mutation uuid:=(p_album->>'mutation')::uuid;
 expected integer:=(p_album->>'revision')::integer;
 actor uuid:=auth.uid();
 a bazar.music_albums;
 tracks jsonb:=p_album->'tracks';
 access_list uuid[];
 artist_name text;
 existing_artist text;
begin
 if not bazar.music_manager(p_household) then raise exception 'Gestion non autorisée' using errcode='42501'; end if;
 if target is null or mutation is null or expected is null then raise exception 'Import incomplet'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target::text,0));
 select * into a from bazar.music_albums where id=target;
 if found then
  if a.household_id<>p_household or not bazar.music_editable(a) then raise exception 'Album inaccessible' using errcode='42501'; end if;
  if a.last_write=mutation and a.last_editor=actor then return jsonb_build_object('id',a.id,'revision',a.revision); end if;
  if a.revision<>expected then raise exception 'Version périmée' using errcode='40001'; end if;
 elsif expected<>0 then raise exception 'Version périmée' using errcode='40001';
 end if;
 artist_name:=coalesce(p_album->>'artist',a.artist,'PhilD');
 artist_name:=btrim(regexp_replace(normalize(artist_name), '[[:space:]]+', ' ', 'g'));
 if char_length(artist_name) not between 1 and 80 then
   raise exception 'Nom d’artiste invalide' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('artist/'||p_household::text||'/'||lower(artist_name),0));
 select m.artist into existing_artist from bazar.music_albums m
   where m.household_id=p_household and lower(m.artist)=lower(artist_name) and bazar.music_visible(m)
   order by m.sort_order limit 1;
 artist_name:=coalesce(existing_artist,artist_name);
 access_list:=array(select distinct value::uuid from jsonb_array_elements_text(coalesce(p_album->'access','[]')));
 if exists(select from unnest(access_list) as person where not bazar.music_member(p_household,person)
   or not exists(select from bazar.music_accounts m where m.household_id=p_household and m.user_id=person)) then
   raise exception 'Compte hors du foyer' using errcode='42501';
 end if;
 if jsonb_typeof(tracks) is distinct from 'array' or jsonb_array_length(tracks) not between 1 and 250
  or not coalesce(bazar.music_media_valid(p_album->>'cover',p_household,target,'cover'),false) then raise exception 'Album incomplet'; end if;
 if exists(select 1 from jsonb_array_elements(tracks) t where t->>'audio' is null
  or not coalesce(bazar.music_media_valid(t->>'audio',p_household,target,'audio'),false)
  or not coalesce(bazar.music_media_valid(t->>'video',p_household,target,'video'),false)) then raise exception 'Média introuvable'; end if;
 insert into bazar.music_albums(id,household_id,creator,title,released,release_format,artist,private,access_list,cover,archived,last_write,last_editor)
 values(target,p_household,actor,p_album->>'title',nullif(p_album->>'release','')::date,
   coalesce(p_album->>'format',a.release_format),artist_name,
   coalesce((p_album->>'private')::boolean,true),access_list,p_album->>'cover',
   coalesce((p_album->>'archived')::boolean,false),mutation,actor)
 on conflict(id) do update set title=excluded.title,released=excluded.released,release_format=excluded.release_format,artist=excluded.artist,private=excluded.private,
   access_list=excluded.access_list,cover=excluded.cover,archived=excluded.archived,
   revision=music_albums.revision+1,last_write=mutation,last_editor=actor
 returning * into a;
 delete from bazar.music_tracks where album_id=target;
 insert into bazar.music_tracks(id,album_id,track_order,title,audio,video,duration,lyrics)
 select (t.value->>'id')::uuid,target,t.ordinality,t.value->>'title',t.value->>'audio',t.value->>'video',
   (t.value->>'duration')::numeric,coalesce(t.value->>'lyrics','')
 from jsonb_array_elements(tracks) with ordinality t;
 return jsonb_build_object('id',a.id,'revision',a.revision);
end
$$;

commit;
