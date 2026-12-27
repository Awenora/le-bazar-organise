-- Dedicated PhilD project only. This account can act through the gateway but has no login.
begin;
insert into auth.users(id,aud,role,banned_until,raw_app_meta_data)
values ('716c4cab-ba5d-4c0b-b38f-907b7b3b940d','authenticated','authenticated','infinity','{}');
insert into bazar.family_access(household_id,auth_user_id)
values ('af675d0b-a396-44ab-aaf2-ff77966f1d45','716c4cab-ba5d-4c0b-b38f-907b7b3b940d');
insert into bazar.music_accounts(household_id,user_id,label,manage)
values ('af675d0b-a396-44ab-aaf2-ff77966f1d45','716c4cab-ba5d-4c0b-b38f-907b7b3b940d','Foyer du Bazar',true);

create function bazar.music_family_gateway(p_action text,p_album jsonb default null,p_path text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 h constant uuid:='af675d0b-a396-44ab-aaf2-ff77966f1d45';
 actor constant uuid:='716c4cab-ba5d-4c0b-b38f-907b7b3b940d';
begin
 -- Only the Edge Function may delegate. Its caller has already been checked in the Bazar.
 if auth.role() is distinct from 'service_role' then
   raise exception 'Passerelle indisponible' using errcode='42501';
 end if;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
 case p_action
   when 'version' then return to_jsonb(bazar.music_version(h));
   when 'library' then return bazar.music_library(h);
   when 'save' then
     if jsonb_array_length(coalesce(p_album->'access','[]'::jsonb))<>0 then
       raise exception 'Ce catalogue utilise les droits du foyer' using errcode='22023';
     end if;
     return bazar.music_save(h,p_album);
   when 'read' then
     return to_jsonb(coalesce(bazar.music_path_uuid(p_path,1)=h and bazar.music_object_allowed(p_path,false),false));
   when 'upload' then
     return to_jsonb(coalesce(bazar.music_path_uuid(p_path,1)=h and bazar.music_object_allowed(p_path,true),false));
   else raise exception 'Action inconnue' using errcode='22023';
 end case;
end
$$;
revoke all on function bazar.music_family_gateway(text,jsonb,text) from public,anon,authenticated;
grant usage on schema bazar to service_role;
grant execute on function bazar.music_family_gateway(text,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
