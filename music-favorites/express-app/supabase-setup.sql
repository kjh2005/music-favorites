-- Run once in the Supabase SQL Editor for the project in config.js.
-- New table name avoids modifying the tables from HW3.
create table if not exists public.music_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null check (length(track_id) between 1 and 150),
  title text not null check (length(title) between 1 and 1000),
  artist text not null check (length(artist) between 1 and 1000),
  genre text not null default 'Other',
  store_url text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id,track_id)
);
alter table public.music_favorites enable row level security;
revoke all on public.music_favorites from anon;
grant select,insert,delete on public.music_favorites to authenticated;
drop policy if exists "Read own music favorites" on public.music_favorites;
create policy "Read own music favorites" on public.music_favorites
  for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Save own music favorites" on public.music_favorites;
create policy "Save own music favorites" on public.music_favorites
  for insert to authenticated with check ((select auth.uid())=user_id);
drop policy if exists "Remove own music favorites" on public.music_favorites;
create policy "Remove own music favorites" on public.music_favorites
  for delete to authenticated using ((select auth.uid())=user_id);
-- Allow the Express server to access favorites
grant usage on schema public to service_role;

grant select, insert, delete
on table public.music_favorites
to service_role;