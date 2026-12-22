begin;
create schema if not exists vdo_private;
revoke all on schema vdo_private from public,anon;
grant usage on schema vdo_private to authenticated;
create table if not exists vdo_private.rooms3(
 member uuid primary key references auth.users(id) on delete cascade,
 voice text not null, since_ts timestamptz not null, hits int not null);
revoke all on vdo_private.rooms3 from public,anon,authenticated;
alter table vdo_private.rooms3 enable row level security;
create or replace function public.alt_enter(p_voice text) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); t timestamptz:=clock_timestamp();
begin
 if u is null or p_voice is null or p_voice !~ '^[1-9][0-9]{15,19}$' then return null; end if;
 insert into vdo_private.rooms3 as r values(u,p_voice,t,1)
 on conflict(member) do update set voice=p_voice,
 hits=case when r.since_ts<=t-interval '1 minute' then 1 else r.hits+1 end,
 since_ts=case when r.since_ts<=t-interval '1 minute' then t else r.since_ts end
 where r.hits<10 or r.since_ts<=t-interval '1 minute';
 if not found then return null; end if;
 return 'alt3:'||p_voice;
end $$;
revoke all on function public.alt_enter(text) from public,anon;
grant execute on function public.alt_enter(text) to authenticated;
create or replace function vdo_private.can_join3(topic text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from vdo_private.rooms3 where member=auth.uid() and topic='alt3:'||voice and since_ts>now()-interval '2 hours')
$$;
revoke all on function vdo_private.can_join3(text) from public,anon;
grant execute on function vdo_private.can_join3(text) to authenticated;
drop policy if exists vdo4_read on realtime.messages;
drop policy if exists vdo4_write on realtime.messages;
drop policy if exists alt3_read on realtime.messages;
drop policy if exists alt3_write on realtime.messages;
create policy alt3_read on realtime.messages for select to authenticated using(extension='presence' and (select vdo_private.can_join3(realtime.topic())));
create policy alt3_write on realtime.messages for insert to authenticated with check(extension='presence' and (select vdo_private.can_join3(realtime.topic())));
drop function if exists public.vdo_enter(text,text);
commit;
