-- Additive, dedicated schema objects. Run only on an isolated Supabase project for validation.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('musique-bazar','musique-bazar',false,52428800,array['audio/mpeg','video/mp4','image/jpeg','image/webp','image/png']);

create table bazar.music_accounts(
 household_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 label text not null,
 manage boolean not null default false,
 primary key(household_id,user_id)
);
create table bazar.music_albums(
 id uuid primary key,
 household_id uuid not null,
 creator uuid not null,
 title text not null check(length(btrim(title)) between 1 and 160),
 released date,
 private boolean not null default true,
 access_list uuid[] not null default '{}',
 cover text,
 archived boolean not null default false,
 sort_order bigint generated always as identity,
 revision integer not null default 1,
 last_write uuid not null,
 last_editor uuid not null
);
create index music_albums_household on bazar.music_albums(household_id,sort_order desc);
create table bazar.music_tracks(
 id uuid primary key,
 album_id uuid not null references bazar.music_albums(id),
 track_order integer not null,
 title text not null check(length(btrim(title)) between 1 and 160),
 audio text not null,
 video text,
 duration numeric check(duration>0 and duration<=86400),
 lyrics text not null default '' check(octet_length(lyrics)<=262144),
 unique(album_id,track_order)
);
alter table bazar.music_accounts enable row level security;
alter table bazar.music_albums enable row level security;
alter table bazar.music_tracks enable row level security;
revoke all on bazar.music_accounts,bazar.music_albums,bazar.music_tracks from public,anon,authenticated;

create function bazar.music_member(p_household uuid,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from bazar.family_access where household_id=p_household and auth_user_id=p_user)
$$;
create function bazar.music_manager(p_household uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select bazar.music_member(p_household,auth.uid()) and exists(
   select 1 from bazar.music_accounts where household_id=p_household and user_id=auth.uid() and manage
 )
$$;
create function bazar.music_visible(a bazar.music_albums) returns boolean
language sql stable security definer set search_path='' as $$
 select bazar.music_member(a.household_id,auth.uid())
   and (not a.private or a.creator=auth.uid() or auth.uid()=any(a.access_list))
$$;
create function bazar.music_editable(a bazar.music_albums) returns boolean
language sql stable security definer set search_path='' as $$
 select bazar.music_manager(a.household_id) and bazar.music_visible(a)
$$;

-- The version describes only albums this session can see. A revocation changes it
-- for the former recipient without telling other accounts about the private album.
create function bazar.music_version(p_household uuid) returns text
language plpgsql stable security definer set search_path='' as $$
begin
 if not bazar.music_member(p_household,auth.uid()) then
  raise exception 'Foyer inaccessible' using errcode='42501';
 end if;
 return (
   select encode(sha256(convert_to(
     concat(bazar.music_manager(p_household), ':', string_agg(a.id::text || '/' || a.revision::text, ',' order by a.id)),
     'UTF8'
   )), 'hex')
   from bazar.music_albums a where a.household_id=p_household and bazar.music_visible(a)
     and (not a.archived or bazar.music_editable(a))
 );
end
$$;

create function bazar.music_library(p_household uuid) returns jsonb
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
       'id',a.id,'title',a.title,'release',a.released,'private',a.private,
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

create function bazar.music_path_uuid(p_name text,p_index integer) returns uuid
language sql immutable set search_path='' as $$
 select case when split_part(p_name,'/',p_index) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   then split_part(p_name,'/',p_index)::uuid end
$$;
create function bazar.music_object_allowed(p_name text,p_write boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare
 h uuid:=bazar.music_path_uuid(p_name,1);
 album uuid:=bazar.music_path_uuid(p_name,2);
 uploader uuid:=bazar.music_path_uuid(p_name,3);
 a bazar.music_albums;
begin
 if h is null or album is null or uploader is null or
  split_part(p_name,'/',4) !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp3|mp4|jpg|webp|png)$'
  or cardinality(string_to_array(p_name,'/'))<>4 or not bazar.music_member(h,auth.uid()) then return false; end if;
 select * into a from bazar.music_albums where id=album;
 if found and a.household_id<>h then return false; end if;
 if p_write then
  return uploader=auth.uid() and bazar.music_manager(h) and (a.id is null or bazar.music_editable(a));
 end if;
 if a.id is null or not bazar.music_visible(a) or (a.archived and not bazar.music_editable(a)) then return false; end if;
 return coalesce(a.cover=p_name,false) or exists(select 1 from bazar.music_tracks where album_id=a.id and (audio=p_name or video=p_name));
end
$$;

-- An attachment must belong to this album and already be present in the private bucket.
create function bazar.music_media_valid(p_path text,p_household uuid,p_album uuid,p_kind text) returns boolean
language sql stable security definer set search_path='' as $$
 select p_path is null or (
   bazar.music_path_uuid(p_path,1)=p_household and bazar.music_path_uuid(p_path,2)=p_album
   and (bazar.music_object_allowed(p_path,true) or bazar.music_object_allowed(p_path,false))
   and exists(select 1 from storage.objects where bucket_id='musique-bazar' and name=p_path
     and case p_kind when 'cover' then name ~ '\.(jpg|webp|png)$' when 'audio' then name ~ '\.mp3$' else name ~ '\.mp4$' end)
 )
$$;

create function bazar.music_save(p_household uuid,p_album jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 target uuid:=(p_album->>'id')::uuid;
 mutation uuid:=(p_album->>'mutation')::uuid;
 expected integer:=(p_album->>'revision')::integer;
 actor uuid:=auth.uid();
 a bazar.music_albums;
 tracks jsonb:=p_album->'tracks';
 access_list uuid[];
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
 insert into bazar.music_albums(id,household_id,creator,title,released,private,access_list,cover,archived,last_write,last_editor)
 values(target,p_household,actor,p_album->>'title',nullif(p_album->>'release','')::date,
   coalesce((p_album->>'private')::boolean,true),access_list,p_album->>'cover',
   coalesce((p_album->>'archived')::boolean,false),mutation,actor)
 on conflict(id) do update set title=excluded.title,released=excluded.released,private=excluded.private,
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

revoke all on function bazar.music_member(uuid,uuid),bazar.music_manager(uuid),
 bazar.music_visible(bazar.music_albums),bazar.music_editable(bazar.music_albums),bazar.music_path_uuid(text,integer),
 bazar.music_media_valid(text,uuid,uuid,text),bazar.music_object_allowed(text,boolean),
 bazar.music_version(uuid),bazar.music_library(uuid),bazar.music_save(uuid,jsonb) from public,anon,authenticated;
grant execute on function bazar.music_version(uuid),bazar.music_library(uuid),bazar.music_save(uuid,jsonb),bazar.music_object_allowed(text,boolean) to authenticated;

create policy bazar_music_read_guard on storage.objects as restrictive for select to authenticated
using (bucket_id<>'musique-bazar' or bazar.music_object_allowed(name,false));
create policy bazar_music_read on storage.objects for select to authenticated
using (bucket_id='musique-bazar');
create policy bazar_music_write_guard on storage.objects as restrictive for insert to authenticated
with check (bucket_id<>'musique-bazar' or bazar.music_object_allowed(name,true));
create policy bazar_music_write on storage.objects for insert to authenticated
with check (bucket_id='musique-bazar');
create policy bazar_music_no_anon_read on storage.objects as restrictive for select to anon
using (bucket_id<>'musique-bazar');
create policy bazar_music_no_anon_write on storage.objects as restrictive for insert to anon
with check (bucket_id<>'musique-bazar');
create policy bazar_music_no_replace on storage.objects as restrictive for update to public
using(bucket_id<>'musique-bazar') with check(bucket_id<>'musique-bazar');
create policy bazar_music_no_delete on storage.objects as restrictive for delete to public
using(bucket_id<>'musique-bazar');
commit;
