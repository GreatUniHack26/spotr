-- Daily usage caps for the voice proxy (apps/web/src/server/voice.ts), replacing the
-- Upstash Redis counters from services/voice-proxy. Run once in the Supabase SQL editor.

create table if not exists public.voice_usage (
  day integer not null,                       -- UTC day number (epoch ms / 86 400 000)
  scope text not null check (char_length(scope) between 1 and 64), -- 'all' or a device UUID
  count integer not null default 0,
  primary key (day, scope)
);

alter table public.voice_usage enable row level security;
revoke all on public.voice_usage from anon, authenticated;

-- Reserves one request against both the global and the per-device cap, atomically.
-- Returns false (and changes nothing) if either cap is already reached.
create or replace function public.voice_reserve(
  usage_day integer,
  device_id text,
  daily_limit integer,
  device_limit integer
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  total integer;
  per_device integer;
begin
  -- One reservation at a time per day, so the checks and increments can't interleave.
  perform pg_advisory_xact_lock(hashtext('spotr-voice'), usage_day);

  select v.count into total from public.voice_usage v where v.day = usage_day and v.scope = 'all';
  select v.count into per_device from public.voice_usage v where v.day = usage_day and v.scope = device_id;
  if coalesce(total, 0) >= daily_limit or coalesce(per_device, 0) >= device_limit then
    return false;
  end if;

  insert into public.voice_usage as u (day, scope, count)
    values (usage_day, 'all', 1), (usage_day, device_id, 1)
    on conflict (day, scope) do update set count = u.count + 1;

  -- Keep a week of history; older rows are never read.
  delete from public.voice_usage where day < usage_day - 7;
  return true;
end;
$$;

grant select, insert, update, delete on public.voice_usage to service_role;
revoke execute on function public.voice_reserve(integer, text, integer, integer) from public, anon, authenticated;
grant execute on function public.voice_reserve(integer, text, integer, integer) to service_role;

-- Same caps for a named pool with its own global row: 'understand' (Claude Haiku command
-- reading) is far cheaper and far more frequent than speech, so it gets its own limits
-- and doesn't use up the speech budget.
create or replace function public.voice_reserve_pool(
  usage_day integer,
  pool text,
  device_id text,
  daily_limit integer,
  device_limit integer
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  total integer;
  per_device integer;
begin
  perform pg_advisory_xact_lock(hashtext('spotr-voice:' || pool), usage_day);
  select v.count into total from public.voice_usage v where v.day = usage_day and v.scope = pool;
  select v.count into per_device from public.voice_usage v where v.day = usage_day and v.scope = pool || ':' || device_id;
  if coalesce(total, 0) >= daily_limit or coalesce(per_device, 0) >= device_limit then
    return false;
  end if;
  insert into public.voice_usage as u (day, scope, count)
    values (usage_day, pool, 1), (usage_day, pool || ':' || device_id, 1)
    on conflict (day, scope) do update set count = u.count + 1;
  return true;
end;
$$;

revoke execute on function public.voice_reserve_pool(integer, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.voice_reserve_pool(integer, text, text, integer, integer) to service_role;
