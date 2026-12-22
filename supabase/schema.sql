-- SKD Practice Center — Supabase/Postgres schema.
-- Mirrors src/types.ts. The MVP stores the same entities in localStorage via
-- src/lib/storage.ts (Repository interface); a SupabaseRepository can implement
-- the same interface against these tables.

create extension if not exists "pgcrypto";

-- Question bank (imported from public/data/index.json + public/data/pdf/<n>.json).
create table if not exists questions (
  id                    text primary key,                 -- e.g. "pdf044-q07"
  category              text not null check (category in ('TIU','TWK','TKP')),
  subtopic              text not null,
  label                 text,
  source_pdf            integer not null,
  source_file           text,
  source_title          text,
  source_question_number integer not null,
  difficulty            text check (difficulty in ('mudah','sedang','sulit')),
  display               text not null default 'text' check (display in ('text','pdf','pdf-expl')),
  question_text         text not null default '',
  options               jsonb,                            -- {"A": "...", ...} or null
  correct_answer        text check (correct_answer in ('A','B','C','D','E')),  -- TIU/TWK
  tkp_scores            jsonb,                            -- {"A":1..5,...} for TKP
  explanation           text not null default '',
  question_regions      jsonb not null default '[]',      -- [{page (0-based), y0, y1}] PDF points
  explanation_pages     jsonb not null default '[]',      -- [0-based page numbers]
  page_width            numeric,
  needs_review          text[] not null default '{}',
  created_at            timestamptz not null default now()
);
create index if not exists questions_category_subtopic_idx on questions (category, subtopic);
create index if not exists questions_source_pdf_idx on questions (source_pdf);

create table if not exists exam_sessions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid references auth.users (id) on delete cascade,
  category           text not null check (category in ('TIU','TWK','TKP','MIXED')),
  selected_subtopics text[] not null default '{}',
  config             jsonb not null,                       -- ExamConfig
  question_ids       text[] not null,                      -- ordered
  total_questions    integer not null,
  duration           integer not null,                     -- minutes
  start_time         timestamptz not null,
  end_time           timestamptz not null,                 -- absolute deadline
  submitted_at       timestamptz,
  auto_submitted     boolean not null default false,
  current_index      integer not null default 0,
  total_score        integer,
  max_score          integer,
  category_scores    jsonb,                                -- {TIU:{total,answered,blank,correct,wrong,score,maxScore}, TKP:{...,tkpDistribution}}
  status             text not null default 'in_progress' check (status in ('in_progress','completed')),
  created_at         timestamptz not null default now()
);
create index if not exists exam_sessions_user_idx on exam_sessions (user_id, start_time desc);

create table if not exists user_answers (
  id              text primary key,                         -- "<session_id>:<question_id>"
  session_id      uuid not null references exam_sessions (id) on delete cascade,
  question_id     text not null references questions (id),
  selected_answer text check (selected_answer in ('A','B','C','D','E')),
  is_marked       boolean not null default false,
  score           integer,                                  -- set on submit
  updated_at      timestamptz not null default now(),
  unique (session_id, question_id)
);
create index if not exists user_answers_question_idx on user_answers (question_id);

-- Derived statistics (can be recomputed from exam_sessions; cached per user).
create table if not exists user_statistics (
  user_id              uuid primary key references auth.users (id) on delete cascade,
  total_sessions       integer not null default 0,
  average_score        numeric not null default 0,          -- % of max score
  best_score           numeric not null default 0,          -- % of max score
  category_performance jsonb not null default '{}',         -- {TIU:{sessions,questions,correct,answered,score,maxScore},...}
  updated_at           timestamptz not null default now()
);

-- Row level security: each user sees only their own progress; questions are public read.
alter table questions enable row level security;
alter table exam_sessions enable row level security;
alter table user_answers enable row level security;
alter table user_statistics enable row level security;

create policy "questions readable" on questions for select using (true);
create policy "own sessions" on exam_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own answers" on user_answers for all
  using (exists (select 1 from exam_sessions s where s.id = session_id and s.user_id = auth.uid()))
  with check (exists (select 1 from exam_sessions s where s.id = session_id and s.user_id = auth.uid()));
create policy "own statistics" on user_statistics for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
