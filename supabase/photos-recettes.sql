-- Installation séparée de la publication du site. Le bucket doit déjà être public.
-- Conserver la configuration du bucket avant application pour un éventuel retour arrière.
begin;

do $$
begin
  if not exists (
    select 1 from storage.buckets where id = 'photos-recettes' and public
  ) then
    raise exception 'Le bucket photos-recettes doit exister et être public.';
  end if;
  if not exists (
    select 1 from pg_class where oid = 'storage.objects'::regclass and relrowsecurity
  ) then
    raise exception 'Le contrôle d’accès de Storage doit être actif.';
  end if;
end $$;

update storage.buckets
set file_size_limit = 3145728,
    allowed_mime_types = array['image/webp', 'image/jpeg']
where id = 'photos-recettes';

-- Un membre du foyer peut ajouter une image dans le dossier dédié de son foyer.
-- Cette règle est aussi restrictive pour ce dossier si une autre règle d’envoi existe.
create policy bazar_recipe_photo_insert_guard on storage.objects
as restrictive for insert to authenticated
with check (
  bucket_id <> 'photos-recettes'
  or split_part(name, '/', 1) <> 'recipes'
  or (
    name ~ '^recipes/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg)$'
    and exists (
      select 1 from bazar.family_access as a
      where a.auth_user_id = (select auth.uid())
        and a.household_id = 'b7322f6b-7918-4e65-996f-ee041d9942ef'::uuid
        and a.household_id::text = split_part(storage.objects.name, '/', 2)
    )
  )
);

create policy bazar_recipe_photo_no_anonymous_insert on storage.objects
as restrictive for insert to anon
with check (bucket_id <> 'photos-recettes' or split_part(name, '/', 1) <> 'recipes');

create policy bazar_recipe_photo_insert on storage.objects
for insert to authenticated
with check (bucket_id = 'photos-recettes' and split_part(name, '/', 1) = 'recipes');

-- Les URL publiques restent accessibles sans règle SELECT ni lien signé.
-- Empêcher le déplacement, l’écrasement et la suppression des photos du Bazar
-- par le navigateur, même si d’autres règles existent pour ce bucket.
create policy bazar_recipe_photo_no_update on storage.objects
as restrictive for update to public
using (bucket_id <> 'photos-recettes' or split_part(name, '/', 1) <> 'recipes')
with check (bucket_id <> 'photos-recettes' or split_part(name, '/', 1) <> 'recipes');

create policy bazar_recipe_photo_no_delete on storage.objects
as restrictive for delete to public
using (bucket_id <> 'photos-recettes' or split_part(name, '/', 1) <> 'recipes');

commit;
