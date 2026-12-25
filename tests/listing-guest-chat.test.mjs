import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('listing and landlord portal wire a separate guest chat',()=>{
 assert.equal(read('property.html').includes('mountListingGuestChat(client'),true);
 assert.equal(read('landlord.html').includes('mountLandlordGuestChat(supabase'),true);
 assert.doesNotMatch(read('tenant.html'),/listing-guest-chat/);
});
test('guest chat scopes reads and writes to the listing and browser', {skip:!process.env.PGLITE_MODULE},async()=>{
 const {PGlite}=await import(process.env.PGLITE_MODULE), db=new PGlite();
 const [owner,other,listing,listing2,token,token2]=Array.from({length:6},()=>randomUUID());
 await db.exec(`create role anon; create role authenticated; create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key, deleted_at timestamptz, banned_until timestamptz);
 create table public.landlords(id uuid primary key,status text);
 create table public.admin_users(user_id uuid primary key);
 create table public.properties(id uuid primary key, landlord_id uuid, property_name text,status text);
 create view public.rentboss_public_listings as select id from properties where status='available';
 insert into auth.users(id) values('${owner}'),('${other}');
 insert into landlords values('${owner}','approved'),('${other}','approved');
 insert into properties values('${listing}','${owner}','Sample Studio','available'),('${listing2}','${other}','Second Unit','available');`);
 await db.exec(read('supabase/migrations/202612250005_listing_guest_chat.sql'));
 const role=async(name,uid='')=>db.exec(`reset role; select set_config('request.jwt.claim.sub','${uid}',false); set role ${name};`);
 const guest=async (action,property,key,body=null,client=null)=>(await db.query(
  'select public.rb_listing_guest_chat_v1($1,$2,$3,$4,$5,$6,$7,$8) x',
  [action,property,key,body,client,'Example Guest','guest@example.test','555-0100'])).rows[0].x;
 const landlord=async(action,thread=null,body=null,client=null)=>(await db.query(
  'select public.rb_listing_landlord_chat_v1($1,$2,$3,$4) x',[action,thread,body,client])).rows[0].x;
 try{
 await role('anon');
 const first=await guest('start',listing,token,'Hello');
 assert.deepEqual(await guest('start',listing,token,'Hello'),first);
 assert.equal((await guest('read',listing,token))[0].body,'Hello');
 await assert.rejects(guest('read',listing,token2),/not available/i);
 await assert.rejects(guest('read',listing2,token),/not available/i);
 await assert.rejects(landlord('read',first.id),/permission denied/);
 await assert.rejects(db.query('select * from rb_listing_chat_private.threads'),/permission denied/);
 const key=randomUUID();
 assert.deepEqual(await guest('send',listing,token,'Follow-up',key),await guest('send',listing,token,'Follow-up',key));
 await role('authenticated',other);
 assert.deepEqual(await landlord('list'),[]);
 await assert.rejects(landlord('read',first.id),/not available/i);
 await assert.rejects(landlord('send',first.id,'wrong landlord',randomUUID()),/not available/i);
 await role('authenticated',owner);
 const inbox=await landlord('list');
 assert.equal(inbox[0].property_name,'Sample Studio');
 assert.equal(inbox[0].phone,'555-0100');
 assert.ok(!('token' in inbox[0])&&!('token_hash' in inbox[0]));
 assert.equal((await landlord('read',first.id)).length,2);
 await landlord('send',first.id,'Yes, available',randomUUID());
 await role('anon');
 const rows=await guest('read',listing,token);
 assert.equal(rows.length,3);
 assert.equal(rows.at(-1).body,'Yes, available');
 assert.equal(rows.at(-1).sender,'landlord');
 await db.exec(`reset role; update properties set status='archived' where id='${listing}';`);
 await role('anon');
 await assert.rejects(guest('start',listing,token2,'Hello'),/not available/i);
 await assert.rejects(guest('send',listing,token,'Still there?',randomUUID()),/not available/i);
 await db.exec(`reset role; insert into admin_users values('${owner}');`);
 await role('authenticated',owner);
 await assert.rejects(landlord('list'),/approved landlord/i);
 }finally{await db.close();}
});
