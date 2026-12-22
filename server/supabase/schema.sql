-- ============================================================
-- Pipline Backend Database Schema (Supabase / PostgreSQL)
-- Review carefully and run in the Supabase SQL Editor.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. Opportunities
-- Stores internships, fresher roles, and hackathons collected
-- from public feeds (Remotive, Arbeitnow, Remote OK) or seeds.
-- ------------------------------------------------------------
create table if not exists public.opportunities (
    id uuid primary key default gen_random_uuid(),
    external_id text,
    title text not null,
    company text not null default 'Company not specified',
    location text not null default 'Not specified',
    url text not null unique,
    source text not null default 'Manual',
    source_url text,
    job_type text not null check (job_type in ('Internship', 'Fresher', 'Hackathon')),
    remote boolean not null default false,
    description text default '',
    tags text[] not null default '{}',
    required_skills text[] not null default '{}',
    posted_at timestamptz,
    deadline timestamptz,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_opportunities_job_type
    on public.opportunities (job_type);

create index if not exists idx_opportunities_remote
    on public.opportunities (remote);

create index if not exists idx_opportunities_source
    on public.opportunities (source);

create index if not exists idx_opportunities_posted_at
    on public.opportunities (posted_at desc);

-- ------------------------------------------------------------
-- 2. Resumes
-- Stores uploaded resume metadata, extracted text, and
-- structured Gemini analysis JSON.
-- ------------------------------------------------------------
create table if not exists public.resumes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users (id) on delete set null,
    file_name text not null,
    file_size_bytes integer,
    raw_text text not null,
    extracted_skills text[] not null default '{}',
    analysis jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_resumes_user_id
    on public.resumes (user_id);

create index if not exists idx_resumes_created_at
    on public.resumes (created_at desc);

-- ------------------------------------------------------------
-- 3. Skill Gap Analyses
-- Stores comparisons between a user's/resume's skills and an
-- opportunity's required skills.
-- ------------------------------------------------------------
create table if not exists public.skill_gap_analyses (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users (id) on delete set null,
    resume_id uuid references public.resumes (id) on delete set null,
    opportunity_id uuid references public.opportunities (id) on delete set null,
    opportunity_title text,
    user_skills text[] not null default '{}',
    required_skills text[] not null default '{}',
    matched_skills text[] not null default '{}',
    missing_skills text[] not null default '{}',
    match_percentage integer not null check (match_percentage >= 0 and match_percentage <= 100),
    recommendations jsonb not null default '[]'::jsonb,
    summary text,
    created_at timestamptz not null default now()
);

create index if not exists idx_skill_gap_user_id
    on public.skill_gap_analyses (user_id);

create index if not exists idx_skill_gap_resume_id
    on public.skill_gap_analyses (resume_id);

-- ------------------------------------------------------------
-- 4. ATS Analyses
-- Stores ATS scoring and actionable feedback results.
-- ------------------------------------------------------------
create table if not exists public.ats_analyses (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users (id) on delete set null,
    resume_id uuid references public.resumes (id) on delete set null,
    target_role text,
    overall_score integer not null check (overall_score >= 0 and overall_score <= 100),
    breakdown jsonb not null default '{}'::jsonb,
    checks jsonb not null default '{}'::jsonb,
    feedback jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists idx_ats_user_id
    on public.ats_analyses (user_id);

create index if not exists idx_ats_resume_id
    on public.ats_analyses (resume_id);

-- ------------------------------------------------------------
-- Updated-at trigger helper
-- ------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_opportunities_updated_at on public.opportunities;
create trigger trg_opportunities_updated_at
    before update on public.opportunities
    for each row execute function public.set_updated_at();

drop trigger if exists trg_resumes_updated_at on public.resumes;
create trigger trg_resumes_updated_at
    before update on public.resumes
    for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- Row Level Security (RLS)
-- NOTE: Using SUPABASE_SERVICE_ROLE_KEY on the Express server
-- bypasses RLS. If you use only the ANON key during local dev,
-- review and adjust policies below to fit your auth setup.
-- ------------------------------------------------------------
alter table public.opportunities enable row level security;
alter table public.resumes enable row level security;
alter table public.skill_gap_analyses enable row level security;
alter table public.ats_analyses enable row level security;

-- Public read access for opportunities catalog
drop policy if exists "Opportunities are publicly readable" on public.opportunities;
create policy "Opportunities are publicly readable"
    on public.opportunities
    for select
    using (true);

-- Authenticated users can read/insert their own records
drop policy if exists "Users manage own resumes" on public.resumes;
create policy "Users manage own resumes"
    on public.resumes
    for all
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists "Users manage own skill gap analyses" on public.skill_gap_analyses;
create policy "Users manage own skill gap analyses"
    on public.skill_gap_analyses
    for all
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists "Users manage own ats analyses" on public.ats_analyses;
create policy "Users manage own ats analyses"
    on public.ats_analyses
    for all
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);
