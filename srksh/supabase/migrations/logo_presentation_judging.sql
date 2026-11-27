-- ==============================================================================
-- LOGO PRESENTATION JUDGING SYSTEM (8 JUDGES, 5 CRITERIA, 50 MARKS TOTAL)
-- ==============================================================================

-- 1. Create judges table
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

-- 2. Create logo_presentation_scores table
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

-- Add to Realtime publication for instant live scoring updates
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

-- 3. Row Level Security (RLS)
alter table public.judges enable row level security;
alter table public.logo_presentation_scores enable row level security;

-- Judges table policies (Anyone can read, anon/authenticated can insert/update)
drop policy if exists "allow read judges" on public.judges;
create policy "allow read judges" on public.judges
  for select using (true);

drop policy if exists "allow manage judges" on public.judges;
create policy "allow manage judges" on public.judges
  for all using (true) with check (true);

-- Scores table policies (Anyone can read, insert and update scores)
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
