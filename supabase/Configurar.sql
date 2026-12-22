-- Projeto dedicado. Execute uma vez e guarde o código retornado.
begin;
create schema if not exists vdo_private;
revoke all on schema vdo_private from public, anon, authenticated;
create table if not exists vdo_private.groups (
  id uuid primary key default gen_random_uuid(),
  code_hash bytea unique not null
);
create table if not exists vdo_private.access (
  member uuid references auth.users(id) on delete cascade,
  group_id uuid references vdo_private.groups(id) on delete cascade,
  voice text not null,
  primary key(member, group_id)
);
revoke all on all tables in schema vdo_private from public, anon, authenticated;

create or replace function public.vdo_enter(p_code text, p_voice text)
returns text language plpgsql security definer set search_path = '' as $$
declare gid uuid; who uuid := auth.uid();
begin
  if who is null or p_voice is null or p_voice !~ '^[0-9]{16,20}$'
    or p_code is null or p_code !~ '^[0-9a-f]{32}$' then return null; end if;
  select id into gid from vdo_private.groups
    where code_hash = sha256(convert_to(p_code,'UTF8'));
  if gid is null then return null; end if;
  insert into vdo_private.access(member,group_id,voice) values(who,gid,p_voice)
    on conflict(member,group_id) do update set voice=excluded.voice;
  return 'vdo4:' || gid::text || ':' || p_voice;
end $$;
revoke all on function public.vdo_enter(text,text) from public,anon;
grant execute on function public.vdo_enter(text,text) to authenticated;

create or replace function vdo_private.allowed(t text) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from vdo_private.access where member=auth.uid()
    and t='vdo4:' || group_id::text || ':' || voice)
$$;
revoke all on function vdo_private.allowed(text) from public,anon;
grant usage on schema vdo_private to authenticated;
grant execute on function vdo_private.allowed(text) to authenticated;
drop policy if exists vdo4_read on realtime.messages;
drop policy if exists vdo4_write on realtime.messages;
create policy vdo4_read on realtime.messages for select to authenticated
 using (extension='presence' and (select vdo_private.allowed(realtime.topic())));
create policy vdo4_write on realtime.messages for insert to authenticated
 with check (extension='presence' and (select vdo_private.allowed(realtime.topic())));
commit;

-- Cada execução deste bloco cria um grupo independente.
with secret as materialized (select replace(gen_random_uuid()::text,'-','') as code),
created as (insert into vdo_private.groups(code_hash)
  select sha256(convert_to(code,'UTF8')) from secret returning id)
select id as grupo, code as codigo from created cross join secret;
