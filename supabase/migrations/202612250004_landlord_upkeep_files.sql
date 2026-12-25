begin;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('rb-landlord-upkeep-files','rb-landlord-upkeep-files',false,10485760,
 array['application/pdf','image/jpeg','image/png','image/webp']::text[]);

-- No UPDATE/DELETE grants or policies are introduced. No public links.
-- Exact owner/item/file structure and repair ownership required for reads and uploads.
create policy rb_upkeep_files_read on storage.objects
 for select to authenticated using(
  bucket_id='rb-landlord-upkeep-files'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and cardinality(storage.foldername(name))=2
  and storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
  and exists(select 1 from public.rb_landlord_upkeep u
    where u.id::text=(storage.foldername(name))[2]
      and u.landlord_id=(select auth.uid()) and u.kind='repair')
  and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
 );
create policy rb_upkeep_files_insert on storage.objects
 for insert to authenticated with check(
  bucket_id='rb-landlord-upkeep-files'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and cardinality(storage.foldername(name))=2
  and storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
  and exists(select 1 from public.rb_landlord_upkeep u
    where u.id::text=(storage.foldername(name))[2]
      and u.landlord_id=(select auth.uid()) and u.kind='repair')
  and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
 );
-- Restrictive fences ensure even an existing broad policy cannot expose this bucket.
create policy rb_upkeep_files_read_fence on storage.objects as restrictive
 for select to authenticated using(bucket_id<>'rb-landlord-upkeep-files' or (
  (storage.foldername(name))[1]=(select auth.uid())::text
  and cardinality(storage.foldername(name))=2
  and storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
  and exists(select 1 from public.rb_landlord_upkeep u where u.id::text=(storage.foldername(name))[2]
    and u.landlord_id=(select auth.uid()) and u.kind='repair')
  and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
 ));
create policy rb_upkeep_files_insert_fence on storage.objects as restrictive
 for insert to authenticated with check(bucket_id<>'rb-landlord-upkeep-files' or (
  (storage.foldername(name))[1]=(select auth.uid())::text
  and cardinality(storage.foldername(name))=2
  and storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
  and exists(select 1 from public.rb_landlord_upkeep u where u.id::text=(storage.foldername(name))[2]
    and u.landlord_id=(select auth.uid()) and u.kind='repair')
  and exists(select 1 from public.landlords l where l.id=(select auth.uid()) and l.status='approved')
 ));
create policy rb_upkeep_files_no_update on storage.objects as restrictive
 for update to public using(bucket_id<>'rb-landlord-upkeep-files') with check(bucket_id<>'rb-landlord-upkeep-files');
create policy rb_upkeep_files_no_delete on storage.objects as restrictive
 for delete to public using(bucket_id<>'rb-landlord-upkeep-files');
create policy rb_upkeep_files_no_anon on storage.objects as restrictive
 for all to anon using(bucket_id<>'rb-landlord-upkeep-files') with check(bucket_id<>'rb-landlord-upkeep-files');
commit;
