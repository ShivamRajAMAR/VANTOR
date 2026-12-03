create extension if not exists pgcrypto;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text unique,
  display_name text,
  skill_level text not null default 'intermediate'
    check (skill_level in ('beginner', 'intermediate', 'advanced', 'expert')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.connected_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('chess_com', 'lichess')),
  username text not null,
  external_user_id text,
  last_synced_at timestamptz,
  sync_status text not null default 'idle'
    check (sync_status in ('idle', 'syncing', 'complete', 'error')),
  sync_error text,
  created_at timestamptz not null default now(),
  unique (user_id, platform, username)
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null default 'manual'
    check (platform in ('chess_com', 'lichess', 'manual', 'professional')),
  external_id text,
  white text not null,
  black text not null,
  white_rating integer,
  black_rating integer,
  user_color text check (user_color in ('white', 'black')),
  result text not null default '*'
    check (result in ('1-0', '0-1', '1/2-1/2', '*')),
  time_control text,
  rated boolean,
  played_at timestamptz,
  opening text,
  eco text,
  pgn text not null,
  imported_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, platform, external_id),
  unique (user_id, id)
);

create index games_user_played_at_idx on public.games (user_id, played_at desc);
create index games_user_opening_idx on public.games (user_id, opening);

create table public.game_moves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id uuid not null,
  ply integer not null check (ply > 0),
  san text not null,
  uci text not null,
  fen_before text not null,
  fen_after text not null,
  evaluation_cp integer,
  best_move_uci text,
  created_at timestamptz not null default now(),
  unique (game_id, ply),
  foreign key (user_id, game_id) references public.games (user_id, id) on delete cascade
);

create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  game_id uuid,
  fen text not null,
  pgn text,
  engine_name text not null,
  engine_version text not null,
  depth integer not null check (depth > 0),
  multipv integer not null default 1 check (multipv between 1 and 10),
  evaluation_cp integer,
  mate_in integer,
  principal_variations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (user_id, game_id) references public.games (user_id, id) on delete cascade
);

create table public.puzzles (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  source_id text not null,
  fen text not null,
  solution_uci text[] not null,
  rating integer check (rating between 0 and 4000),
  themes text[] not null default '{}',
  attribution text not null,
  license text not null,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  unique (source, source_id)
);

create table public.puzzle_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  puzzle_id uuid not null references public.puzzles (id) on delete cascade,
  solved boolean not null,
  hints_used integer not null default 0 check (hints_used >= 0),
  elapsed_ms integer check (elapsed_ms >= 0),
  attempted_at timestamptz not null default now()
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  module text not null check (module in ('openings', 'middlegame', 'endgame', 'tactics', 'positional')),
  skill_level text not null default 'all',
  content jsonb not null default '{}'::jsonb,
  source text,
  attribution text,
  license text,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.openings (
  id uuid primary key default gen_random_uuid(),
  eco text not null,
  name text not null,
  moves_uci text[] not null default '{}',
  parent_id uuid references public.openings (id) on delete set null,
  source text,
  attribution text,
  license text,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  unique (eco, name, moves_uci)
);

create index openings_name_search_idx on public.openings using gin (to_tsvector('simple', name));

create table public.repertoire (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  opening_id uuid references public.openings (id) on delete set null,
  color text not null check (color in ('white', 'black')),
  name text not null,
  moves_uci text[] not null,
  notes text,
  review_due_at timestamptz,
  review_interval_days integer not null default 1 check (review_interval_days > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.streaks (
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_type text not null check (activity_type in ('puzzles', 'lessons', 'analysis', 'practice')),
  current_days integer not null default 0 check (current_days >= 0),
  longest_days integer not null default 0 check (longest_days >= current_days),
  last_activity_date date,
  updated_at timestamptz not null default now(),
  primary key (user_id, activity_type)
);

create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  achievement_key text not null,
  unlocked_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  unique (user_id, achievement_key)
);

create table public.progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null,
  metric text not null,
  value numeric not null default 0,
  recorded_on date not null default current_date,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, category, metric, recorded_on)
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  board_theme text not null default 'classic',
  piece_set text not null default 'standard',
  board_flipped boolean not null default false,
  engine_settings jsonb not null default '{"depth":16,"multipv":3}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.connected_accounts enable row level security;
alter table public.games enable row level security;
alter table public.game_moves enable row level security;
alter table public.analyses enable row level security;
alter table public.puzzles enable row level security;
alter table public.puzzle_attempts enable row level security;
alter table public.lessons enable row level security;
alter table public.openings enable row level security;
alter table public.repertoire enable row level security;
alter table public.streaks enable row level security;
alter table public.achievements enable row level security;
alter table public.progress enable row level security;
alter table public.user_preferences enable row level security;

create policy "Users manage their own profile" on public.profiles
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users manage their connected accounts" on public.connected_accounts
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users manage their games" on public.games
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users manage their game moves" on public.game_moves
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users manage their analyses" on public.analyses
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users read public puzzles" on public.puzzles
  for select using (is_public);
create policy "Users manage their puzzle attempts" on public.puzzle_attempts
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users read public lessons" on public.lessons
  for select using (is_public);
create policy "Users read public openings" on public.openings
  for select using (is_public);
create policy "Users manage their repertoire" on public.repertoire
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users manage their streaks" on public.streaks
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users manage their achievements" on public.achievements
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users manage their progress" on public.progress
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users manage their preferences" on public.user_preferences
  for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
