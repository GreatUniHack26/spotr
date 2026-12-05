begin;

create table if not exists public.activation_keys (
  email text primary key references public.waitlist (email) on delete cascade,
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_device_id text check (char_length(redeemed_device_id) between 1 and 128)
);

alter table public.activation_keys enable row level security;
revoke all on public.activation_keys from anon, authenticated;

create or replace function public.signup_for_activation(
  signup_email text,
  signup_platform text,
  signup_user_agent text,
  activation_hash text
) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  insert into public.waitlist (email, platform, user_agent)
    values (signup_email, signup_platform, signup_user_agent)
    on conflict (email) do nothing;

  insert into public.activation_keys (email, key_hash)
    values (signup_email, activation_hash)
    on conflict (email) do nothing;
  return found;
end;
$$;

create or replace function public.redeem_activation(
  activation_hash text,
  device_id text
) returns boolean
language sql
set search_path = ''
as $$
  with redeemed as (
    update public.activation_keys
    set redeemed_at = coalesce(redeemed_at, now()), redeemed_device_id = device_id
    where key_hash = activation_hash
      and (redeemed_at is null or (device_id is not null and redeemed_device_id = device_id))
    returning 1
  )
  select exists (select 1 from redeemed);
$$;

grant select, insert, update on public.activation_keys to service_role;
revoke execute on function public.signup_for_activation(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.redeem_activation(text, text) from public, anon, authenticated;
grant execute on function public.signup_for_activation(text, text, text, text) to service_role;
grant execute on function public.redeem_activation(text, text) to service_role;

commit;
