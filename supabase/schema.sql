-- Run this in the Supabase SQL editor for your project.

create table if not exists game_state (
  id int primary key default 1,
  status text not null default 'lobby', -- 'lobby' | 'active' | 'finished'
  current_index int not null default -1,
  question_order jsonb -- shuffled list of question indexes for the current game
);

-- Migration for a table created before question_order existed.
alter table game_state add column if not exists question_order jsonb;

insert into game_state (id, status, current_index)
values (1, 'lobby', -1)
on conflict (id) do nothing;

create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  score int not null default 0,
  last_answered_index int not null default -1,
  last_answer_choice int not null default -1, -- which answer index the player picked
  created_at timestamptz not null default now()
);

-- Migration for a table created before last_answer_choice existed.
alter table players add column if not exists last_answer_choice int not null default -1;

-- No auth in this app: disable RLS so the anon key can read/write freely.
alter table game_state disable row level security;
alter table players disable row level security;

-- Enable realtime updates for both tables.
alter publication supabase_realtime add table game_state;
alter publication supabase_realtime add table players;
