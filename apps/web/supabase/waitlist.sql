-- Waitlist table for the landing page. Run once in the Supabase SQL editor.
-- Separate from the app schema in /database: this holds marketing signups only.

create table if not exists public.waitlist (
  id bigint generated always as identity primary key,
  email text not null unique check (char_length(email) <= 254),
  platform text check (platform in ('ios', 'android', 'both')),
  source text not null default 'landing',
  user_agent text,
  created_at timestamptz not null default now()
);

-- Only the server (service role) writes; nothing is readable with the public anon key.
alter table public.waitlist enable row level security;
revoke all on public.waitlist from anon, authenticated;
grant select, insert on public.waitlist to service_role;
