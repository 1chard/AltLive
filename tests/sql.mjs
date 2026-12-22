import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
try {
await db.exec(`create role anon;create role authenticated;create schema auth;create schema realtime;
create table auth.users(id uuid primary key);
insert into auth.users values('22222222-2222-4222-8222-222222222222');
create function auth.uid() returns uuid language sql as $$ select '22222222-2222-4222-8222-222222222222'::uuid $$;
create function realtime.topic() returns text language sql as $$ select current_setting('test.topic') $$;
create table realtime.messages(extension text);
alter table realtime.messages enable row level security;
grant usage on schema realtime to authenticated;
grant insert,select on realtime.messages to authenticated;`);
const res=await db.exec(readFileSync("supabase/Configurar.sql","utf8"));
const {grupo,codigo}=res.at(-1).rows[0];
await db.exec('set role authenticated');
const voice="123456789123456789",topic="vdo4:"+grupo+":"+voice;
const enter=async (c,v)=>(await db.query("select public.vdo_enter($1,$2) as t",[c,v])).rows[0].t;
assert.equal(await enter("0".repeat(32),voice),null);
assert.equal(await enter(codigo,"x"),null);
assert.equal(await enter(codigo,voice),topic);
await db.exec("set test.topic='"+topic+"';insert into realtime.messages values ('presence');");
assert.equal((await db.query('select * from realtime.messages')).rows.length,1);
await enter(codigo,voice+"1");
assert.equal((await db.query('select * from realtime.messages')).rows.length,0);
await assert.rejects(db.exec("insert into realtime.messages values ('presence')"),/row-level security/);
console.log("SQL OK");
} catch(e){console.error(e.message);process.exitCode=1}finally{await db.close()}
