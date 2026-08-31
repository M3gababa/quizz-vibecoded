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

-- No auth at the DB layer: RLS is enabled, but the policies below mirror
-- exactly what the app already does with the anon key (this is a hygiene
-- baseline, not a security boundary — anon can still read/write everything
-- these policies allow).
alter table game_state enable row level security;
alter table players enable row level security;

drop policy if exists "game_state_select_all" on game_state;
create policy "game_state_select_all" on game_state for select using (true);

drop policy if exists "game_state_update_all" on game_state;
create policy "game_state_update_all" on game_state for update using (true) with check (true);

drop policy if exists "players_select_all" on players;
create policy "players_select_all" on players for select using (true);

drop policy if exists "players_insert_all" on players;
create policy "players_insert_all" on players for insert with check (true);

drop policy if exists "players_update_all" on players;
create policy "players_update_all" on players for update using (true) with check (true);

drop policy if exists "players_delete_all" on players;
create policy "players_delete_all" on players for delete using (true);

-- Enable realtime updates for both tables.
alter publication supabase_realtime add table game_state;
alter publication supabase_realtime add table players;
