-- ==============================================================================
-- SRKSH — Consolidated Migration: All Latest Features
-- Includes:
--   1. WhatsApp Notifications, Captain Phones, and Meta Cloud API Settings
--   2. Team Leader Roster Management & Member Photo Upload RPCs
--   3. Cricket Ball-by-Ball Scoring Engine, Deliveries & Realtime
--
-- Instructions: Copy and paste this entire script into your Supabase SQL Editor
-- (Dashboard -> SQL Editor -> New Query) and click "Run".
-- ==============================================================================

-- ==============================================================================
-- 1. WHATSAPP NOTIFICATIONS & CLOUD API CONFIGURATION
-- ==============================================================================

-- Add captain phone to teams
alter table public.teams
  add column if not exists captain_phone text;

-- Add WhatsApp settings to site_settings
alter table public.site_settings
  add column if not exists whatsapp_group_url text,
  add column if not exists whatsapp_sender_phone text;

-- Create whatsapp_recipients table for coordinators / admins
create table if not exists public.whatsapp_recipients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  role text default 'Coordinator',
  created_at timestamptz not null default now()
);

alter table public.whatsapp_recipients enable row level security;

drop policy if exists "admin read whatsapp_recipients" on public.whatsapp_recipients;
create policy "admin read whatsapp_recipients" on public.whatsapp_recipients
  for select using (true);

drop policy if exists "admin write whatsapp_recipients" on public.whatsapp_recipients;
create policy "admin write whatsapp_recipients" on public.whatsapp_recipients
  for all using (public.is_admin()) with check (public.is_admin());

grant select on public.whatsapp_recipients to anon, authenticated;
grant all on public.whatsapp_recipients to authenticated;

-- WhatsApp API Settings (Meta Cloud API)
create table if not exists public.whatsapp_api_settings (
  id int primary key default 1 check (id = 1),
  provider text not null default 'meta',
  phone_number_id text,
  access_token text,
  webhook_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_api_settings enable row level security;

drop policy if exists "admin read whatsapp_api_settings" on public.whatsapp_api_settings;
create policy "admin read whatsapp_api_settings" on public.whatsapp_api_settings
  for select using (public.is_admin());

drop policy if exists "admin write whatsapp_api_settings" on public.whatsapp_api_settings;
create policy "admin write whatsapp_api_settings" on public.whatsapp_api_settings
  for all using (public.is_admin()) with check (public.is_admin());

grant all on public.whatsapp_api_settings to authenticated;

-- Insert / Upsert configured Meta WhatsApp Cloud API credentials
insert into public.whatsapp_api_settings (id, provider, phone_number_id, access_token, updated_at)
values (
  1,
  'meta',
  '1513070905222241',
  'EAAQGZCZABiv8QBS1ZC2kJy84gDzFEZBst0Fz0Cm1XsZBompRrLNhtZBLA6ybvZAoDptBvoH4ByljLH4QCy4hNXbrZBkqZBtmY8e8WRZAXiSBAoxZAz2nncnBQV4U0hz1nJeds84B4oetQykmkcSZCYla9WrZBX7GcHwOC0kXZCGChTbKxjP0F8mikvcTaZBaJbEEiwfZCFri9ujaARCKqiTr65NhJb2k7oOotfyLJIqdB95hZAhTV8nOZCkIvpK10xZBOlVGVr1NWsVzQNZBQsz0jzKiikBM4P6OUAZDZD',
  now()
)
on conflict (id) do update
set provider = excluded.provider,
    phone_number_id = excluded.phone_number_id,
    access_token = excluded.access_token,
    updated_at = now();


-- ==============================================================================
-- 2. TEAM LEADER MEMBER ROSTER & PHOTO MANAGEMENT (RPCS)
-- ==============================================================================

-- 2.1 Add Member
create or replace function public.team_leader_add_member(
  p_team_id uuid,
  p_pin text,
  p_name text,
  p_photo_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_name text;
  v_new_id uuid;
  v_next_sort int;
begin
  if not exists (select 1 from public.team_credentials where team_id = p_team_id and btrim(pin) = btrim(p_pin)) then
    raise exception 'Invalid team passcode';
  end if;

  v_clean_name := btrim(p_name);
  if v_clean_name = '' then
    raise exception 'Member name cannot be blank';
  end if;

  if exists (
    select 1 from public.team_members
    where team_id = p_team_id and lower(btrim(name)) = lower(v_clean_name)
  ) then
    raise exception 'A member with this name is already on your team roster';
  end if;

  select coalesce(max(sort_order), 0) + 1 into v_next_sort
  from public.team_members where team_id = p_team_id;

  insert into public.team_members (team_id, name, photo_path, sort_order)
  values (p_team_id, v_clean_name, p_photo_path, v_next_sort)
  returning id into v_new_id;

  return jsonb_build_object(
    'id', v_new_id,
    'name', v_clean_name,
    'photo_path', p_photo_path,
    'sort_order', v_next_sort
  );
end $$;
grant execute on function public.team_leader_add_member(uuid, text, text, text) to anon, authenticated;

-- 2.2 Update Member
create or replace function public.team_leader_update_member(
  p_team_id uuid,
  p_pin text,
  p_member_id uuid,
  p_name text,
  p_photo_path text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_name text;
begin
  if not exists (select 1 from public.team_credentials where team_id = p_team_id and btrim(pin) = btrim(p_pin)) then
    raise exception 'Invalid team passcode';
  end if;

  v_clean_name := btrim(p_name);
  if v_clean_name = '' then
    raise exception 'Member name cannot be blank';
  end if;

  if not exists (select 1 from public.team_members where id = p_member_id and team_id = p_team_id) then
    raise exception 'Member not found on your team roster';
  end if;

  if exists (
    select 1 from public.team_members
    where team_id = p_team_id and id <> p_member_id and lower(btrim(name)) = lower(v_clean_name)
  ) then
    raise exception 'Another member in the team already has this name';
  end if;

  update public.team_members
  set name = v_clean_name,
      photo_path = p_photo_path
  where id = p_member_id and team_id = p_team_id;

  update public.sport_participants
  set player_name = v_clean_name
  where member_id = p_member_id and team_id = p_team_id;
end $$;
grant execute on function public.team_leader_update_member(uuid, text, uuid, text, text) to anon, authenticated;

-- 2.3 Delete Member
create or replace function public.team_leader_delete_member(
  p_team_id uuid,
  p_pin text,
  p_member_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.team_credentials where team_id = p_team_id and btrim(pin) = btrim(p_pin)) then
    raise exception 'Invalid team passcode';
  end if;

  if exists (
    select 1 from public.teams t
    join public.team_members tm on tm.team_id = t.id and lower(btrim(tm.name)) = lower(btrim(t.captain_name))
    where tm.id = p_member_id and t.id = p_team_id
  ) then
    raise exception 'Cannot remove team captain from the roster';
  end if;

  delete from public.sport_participants where member_id = p_member_id and team_id = p_team_id;
  delete from public.team_members where id = p_member_id and team_id = p_team_id;
end $$;
grant execute on function public.team_leader_delete_member(uuid, text, uuid) to anon, authenticated;

-- 2.4 Update Captain Photo
create or replace function public.team_leader_update_captain_photo(
  p_team_id uuid,
  p_pin text,
  p_photo_path text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.team_credentials where team_id = p_team_id and btrim(pin) = btrim(p_pin)) then
    raise exception 'Invalid team passcode';
  end if;

  update public.teams
  set captain_photo_path = p_photo_path,
      updated_at = now()
  where id = p_team_id;

  update public.team_members tm
  set photo_path = p_photo_path
  from public.teams t
  where t.id = p_team_id
    and tm.team_id = p_team_id
    and lower(btrim(tm.name)) = lower(btrim(t.captain_name));
end $$;
grant execute on function public.team_leader_update_captain_photo(uuid, text, text) to anon, authenticated;

-- 2.5 Storage Policies on srksh-media for Member Photos
drop policy if exists "media member insert" on storage.objects;
create policy "media member insert" on storage.objects for insert
  with check (bucket_id = 'srksh-media');

drop policy if exists "media member update" on storage.objects;
create policy "media member update" on storage.objects for update
  using (bucket_id = 'srksh-media');

drop policy if exists "media member delete" on storage.objects;
create policy "media member delete" on storage.objects for delete
  using (bucket_id = 'srksh-media');


-- ==============================================================================
-- 3. CRICKET BALL-BY-BALL SCORING ENGINE & REALTIME
-- ==============================================================================

create table if not exists public.cricket_matches (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.sport_matches(id) on delete cascade unique,
  overs_limit int not null default 15,
  toss_winner_team_id uuid references public.teams(id) on delete set null,
  toss_decision text check (toss_decision in ('bat', 'field') or toss_decision is null),
  current_innings int not null default 1 check (current_innings in (1, 2)),
  batting_first_team_id uuid references public.teams(id) on delete set null,
  striker_name text,
  non_striker_name text,
  bowler_name text,
  status text not null default 'innings1' check (status in ('not_started', 'innings1', 'break', 'innings2', 'completed')),
  target_runs int,
  innings1_runs int not null default 0,
  innings1_wickets int not null default 0,
  innings1_legal_balls int not null default 0,
  innings2_runs int not null default 0,
  innings2_wickets int not null default 0,
  innings2_legal_balls int not null default 0,
  winner_team_id uuid references public.teams(id) on delete set null,
  result_summary text,
  player_of_match text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.cricket_deliveries (
  id uuid primary key default gen_random_uuid(),
  cricket_match_id uuid not null references public.cricket_matches(id) on delete cascade,
  innings int not null default 1 check (innings in (1, 2)),
  over_number int not null default 0,
  ball_in_over int not null default 0,
  striker_name text not null,
  non_striker_name text,
  bowler_name text not null,
  runs_batter int not null default 0,
  is_extra boolean not null default false,
  extra_type text check (extra_type in ('wide', 'no_ball', 'bye', 'leg_bye', 'penalty') or extra_type is null),
  extra_runs int not null default 0,
  is_wicket boolean not null default false,
  wicket_type text check (wicket_type in ('bowled', 'caught', 'run_out', 'stumped', 'lbw', 'hit_wicket') or wicket_type is null),
  player_dismissed text,
  fielder_name text,
  commentary text,
  created_at timestamptz default now()
);

-- Make non_striker_name nullable if it was previously created as not null
alter table public.cricket_deliveries
  alter column non_striker_name drop not null;

create index if not exists idx_cricket_matches_match_id on public.cricket_matches(match_id);
create index if not exists idx_cricket_deliveries_match on public.cricket_deliveries(cricket_match_id, innings, over_number);

alter table public.cricket_matches enable row level security;
alter table public.cricket_deliveries enable row level security;

drop policy if exists "Public read cricket_matches" on public.cricket_matches;
create policy "Public read cricket_matches" on public.cricket_matches for select using (true);

drop policy if exists "Admin insert cricket_matches" on public.cricket_matches;
create policy "Admin insert cricket_matches" on public.cricket_matches for insert with check (public.is_admin());

drop policy if exists "Admin update cricket_matches" on public.cricket_matches;
create policy "Admin update cricket_matches" on public.cricket_matches for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin delete cricket_matches" on public.cricket_matches;
create policy "Admin delete cricket_matches" on public.cricket_matches for delete using (public.is_admin());

drop policy if exists "Public read cricket_deliveries" on public.cricket_deliveries;
create policy "Public read cricket_deliveries" on public.cricket_deliveries for select using (true);

drop policy if exists "Admin insert cricket_deliveries" on public.cricket_deliveries;
create policy "Admin insert cricket_deliveries" on public.cricket_deliveries for insert with check (public.is_admin());

drop policy if exists "Admin update cricket_deliveries" on public.cricket_deliveries;
create policy "Admin update cricket_deliveries" on public.cricket_deliveries for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin delete cricket_deliveries" on public.cricket_deliveries;
create policy "Admin delete cricket_deliveries" on public.cricket_deliveries for delete using (public.is_admin());

grant select on public.cricket_matches to anon, authenticated;
grant all on public.cricket_matches to authenticated;
grant select on public.cricket_deliveries to anon, authenticated;
grant all on public.cricket_deliveries to authenticated;

-- Realtime Publication for zero-click live updates
do $$
begin
  alter publication supabase_realtime add table public.cricket_matches;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.cricket_deliveries;
exception when others then null;
end $$;

-- ==============================================================================
-- 4. LOGO PRESENTATION JUDGING SYSTEM (8 JUDGES, 5 CRITERIA, 50 MARKS TOTAL)
-- ==============================================================================

-- 4.1 Create judges table
create table if not exists public.judges (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Seed initial 8 judges if not already existing
insert into public.judges (name, sort_order)
values
  ('Judge 1', 1),
  ('Judge 2', 2),
  ('Judge 3', 3),
  ('Judge 4', 4),
  ('Judge 5', 5),
  ('Judge 6', 6),
  ('Judge 7', 7),
  ('Judge 8', 8)
on conflict (name) do nothing;

-- 4.2 Create logo_presentation_scores table
create table if not exists public.logo_presentation_scores (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  judge_id uuid not null references public.judges(id) on delete cascade,
  teamwork_marks numeric(4,1) not null default 0 check (teamwork_marks >= 0 and teamwork_marks <= 10),
  viva_marks numeric(4,1) not null default 0 check (viva_marks >= 0 and viva_marks <= 10),
  video_marks numeric(4,1) not null default 0 check (video_marks >= 0 and video_marks <= 10),
  presentation_marks numeric(4,1) not null default 0 check (presentation_marks >= 0 and presentation_marks <= 10),
  design_marks numeric(4,1) not null default 0 check (design_marks >= 0 and design_marks <= 10),
  total_score numeric(5,1) generated always as (
    teamwork_marks + viva_marks + video_marks + presentation_marks + design_marks
  ) stored,
  notes text,
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint unique_team_judge unique (team_id, judge_id)
);

-- 4.3 Add to Realtime publication for instant live scoring updates
do $$
begin
  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'judges'
  ) then
    alter publication supabase_realtime add table public.judges;
  end if;

  if not exists (
    select 1 from pg_publication_tables 
    where pubname = 'supabase_realtime' and tablename = 'logo_presentation_scores'
  ) then
    alter publication supabase_realtime add table public.logo_presentation_scores;
  end if;
end $$;

-- 4.4 Row Level Security (RLS)
alter table public.judges enable row level security;
alter table public.logo_presentation_scores enable row level security;

drop policy if exists "allow read judges" on public.judges;
create policy "allow read judges" on public.judges
  for select using (true);

drop policy if exists "allow manage judges" on public.judges;
create policy "allow manage judges" on public.judges
  for all using (true) with check (true);

drop policy if exists "allow read logo_presentation_scores" on public.logo_presentation_scores;
create policy "allow read logo_presentation_scores" on public.logo_presentation_scores
  for select using (true);

drop policy if exists "allow insert logo_presentation_scores" on public.logo_presentation_scores;
create policy "allow insert logo_presentation_scores" on public.logo_presentation_scores
  for insert with check (true);

drop policy if exists "allow update logo_presentation_scores" on public.logo_presentation_scores;
create policy "allow update logo_presentation_scores" on public.logo_presentation_scores
  for update using (true) with check (true);

drop policy if exists "allow delete logo_presentation_scores" on public.logo_presentation_scores;
create policy "allow delete logo_presentation_scores" on public.logo_presentation_scores
  for delete using (true);

grant select, insert, update, delete on public.judges to anon, authenticated;
grant select, insert, update, delete on public.logo_presentation_scores to anon, authenticated;

