-- ============================================================================
-- Stickman Director Studio — Initial Supabase Schema, RLS & Media Storage
-- Safe to run automatically via Supabase GitHub Integration or SQL Editor.
-- ============================================================================

-- 1. User Profiles & Per-User Studio Settings
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text not null default 'Creative Director',
  studio_handle text not null default '@director',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Auto-create a profile row whenever a new user signs up via Supabase Auth
create or replace function public.handle_new_studio_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_name text;
  derived_handle text;
begin
  raw_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'director'), '@', 1)
  );
  derived_handle := '@' || regexp_replace(lower(raw_name), '[^a-z0-9_]+', '', 'g');
  if length(derived_handle) < 2 then
    derived_handle := '@director';
  end if;

  insert into public.profiles (id, email, display_name, studio_handle)
  values (new.id, new.email, raw_name, derived_handle)
  on conflict (id) do update
    set email = excluded.email,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_studio on auth.users;
create trigger on_auth_user_created_studio
  after insert on auth.users
  for each row execute procedure public.handle_new_studio_user();

-- 2. Per-User Studio Projects (Channels, Episodes, Cast, Props, Scenes, Renders)
create table if not exists public.studio_projects (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  channel_name text not null default 'Untitled Channel',
  episode_number integer not null default 1,
  status text not null default 'draft',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_studio_projects_user_updated
  on public.studio_projects (user_id, updated_at desc);

create index if not exists idx_studio_projects_user_channel
  on public.studio_projects (user_id, channel_name);

alter table public.studio_projects enable row level security;

drop policy if exists "Users can view own studio projects" on public.studio_projects;
create policy "Users can view own studio projects"
  on public.studio_projects
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own studio projects" on public.studio_projects;
create policy "Users can insert own studio projects"
  on public.studio_projects
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own studio projects" on public.studio_projects;
create policy "Users can update own studio projects"
  on public.studio_projects
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own studio projects" on public.studio_projects;
create policy "Users can delete own studio projects"
  on public.studio_projects
  for delete
  using (auth.uid() = user_id);

-- 3. Cloud Media Storage Bucket for Generated Artwork, Audio & Video Clips
insert into storage.buckets (id, name, public)
values ('studio-media', 'studio-media', true)
on conflict (id) do nothing;

drop policy if exists "Public read for studio media" on storage.objects;
create policy "Public read for studio media"
  on storage.objects
  for select
  using (bucket_id = 'studio-media');

drop policy if exists "Authenticated users upload own studio media" on storage.objects;
create policy "Authenticated users upload own studio media"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'studio-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Authenticated users update own studio media" on storage.objects;
create policy "Authenticated users update own studio media"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'studio-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Authenticated users delete own studio media" on storage.objects;
create policy "Authenticated users delete own studio media"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'studio-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
