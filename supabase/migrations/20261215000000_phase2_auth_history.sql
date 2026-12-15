create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  creator_email text,
  creator_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  round_number integer not null check (round_number > 0),
  timestamp timestamptz not null default now(),
  mode text not null check (mode in ('evaluate', 'brief')),
  material_type text not null,
  material_title text,
  format text,
  target_video_duration_seconds integer,
  detected_duration_seconds numeric,
  start_time_seconds numeric,
  end_time_seconds numeric,
  file_name text,
  file_mime_type text,
  text_content text not null default '',
  selected_personas jsonb not null default '[]'::jsonb,
  score_display_mode text not null default 'exact' check (score_display_mode in ('exact', 'half')),
  overall_score numeric,
  full_results jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (session_id, round_number)
);

create index if not exists sessions_user_id_idx on public.sessions(user_id);
create index if not exists sessions_updated_at_idx on public.sessions(updated_at desc);
create index if not exists rounds_session_id_idx on public.rounds(session_id);

alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.rounds enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create policy "profiles_select_own_or_admin"
on public.profiles for select
to authenticated
using (id = auth.uid() or public.is_admin());

create policy "profiles_update_own"
on public.profiles for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy "sessions_select_own_or_admin"
on public.sessions for select
to authenticated
using (user_id = auth.uid() or public.is_admin());

create policy "sessions_insert_own"
on public.sessions for insert
to authenticated
with check (user_id = auth.uid());

create policy "sessions_update_own"
on public.sessions for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "sessions_delete_own"
on public.sessions for delete
to authenticated
using (user_id = auth.uid());

create policy "rounds_select_own_or_admin"
on public.rounds for select
to authenticated
using (
  exists (
    select 1 from public.sessions s
    where s.id = session_id
      and (s.user_id = auth.uid() or public.is_admin())
  )
);

create policy "rounds_insert_own"
on public.rounds for insert
to authenticated
with check (
  exists (
    select 1 from public.sessions s
    where s.id = session_id and s.user_id = auth.uid()
  )
);

create policy "rounds_update_own"
on public.rounds for update
to authenticated
using (
  exists (
    select 1 from public.sessions s
    where s.id = session_id and s.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.sessions s
    where s.id = session_id and s.user_id = auth.uid()
  )
);

create policy "rounds_delete_own"
on public.rounds for delete
to authenticated
using (
  exists (
    select 1 from public.sessions s
    where s.id = session_id and s.user_id = auth.uid()
  )
);

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    'user'
  )
  on conflict (id) do update
    set email = excluded.email,
        name = coalesce(excluded.name, public.profiles.name),
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update of email, raw_user_meta_data on auth.users
for each row execute function public.handle_new_auth_user();
