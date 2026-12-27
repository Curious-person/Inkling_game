-- The whole Inkling database in one file, for an empty Postgres 15 or newer.
-- Made by "npm run db:bundle" from database/migrations. Edit those, not this.

begin;
create table schema_migrations (name text primary key, applied_at timestamptz not null default now());
alter table schema_migrations enable row level security;

-- ===== 001_tables.sql =====
-- Inkling: tables. Postgres 15 or newer.
-- Only the server talks to these tables. Row level security is on with no policies, so if this
-- runs on Supabase, a browser holding the public key can read nothing, including where words are hidden.

-- ---------- Choices the host and players pick from ----------

create table themes (
  id          text primary key check (id ~ '^[a-z]+$'),
  name        text not null unique,
  sort_order  smallint not null unique
);

create table words (
  id          bigint generated always as identity primary key,
  theme_id    text not null references themes (id),
  text        text not null check (text ~ '^[A-Z]{4,10}$'),   -- 10 letters is the widest the small grid can hold
  is_active   boolean not null default true,                  -- switch a word off without losing past games
  source      text not null default 'built-in' check (source in ('built-in', 'datamuse')),
  unique (theme_id, text)
);

create table grid_sizes (
  id          text primary key check (id in ('s', 'm', 'l')),
  name        text not null,
  size        smallint not null unique,
  word_count  smallint not null
);

create table avatars (
  id          text primary key,
  label       text not null,
  file        text not null,
  sort_order  smallint not null unique
);

create table player_colors (
  slot        smallint primary key check (slot between 0 and 7),  -- 0 is the host's red
  name        text not null unique,
  hex         text not null unique check (hex ~ '^#[0-9a-f]{6}$'),
  text_hex    text not null check (text_hex ~ '^#[0-9a-f]{6}$')   -- readable text on that color
);

-- ---------- Rooms and the people in them ----------

create table rooms (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[a-z2-9]{6}$'),  -- the end of the share link
  status        text not null default 'lobby' check (status in ('lobby', 'playing', 'results', 'closed')),
  mode          text not null default 'race' check (mode in ('race', 'coop')),
  theme_id      text not null references themes (id),
  grid_id       text not null references grid_sizes (id),
  time_limit    integer not null check (time_limit in (180, 300, 600)),  -- seconds
  host_id       uuid,
  created_at    timestamptz not null default now(),
  empty_since   timestamptz                                              -- set while nobody is connected
);

create table players (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid not null references rooms (id) on delete cascade,
  nickname      text not null check (char_length(nickname) between 1 and 16 and nickname = btrim(nickname)),
  avatar_id     text not null references avatars (id),
  color_slot    smallint not null references player_colors (slot),
  token_hash    bytea not null,          -- sha256 of the secret kept in the player's browser, for rejoining
  is_connected  boolean not null default true,
  joined_at     timestamptz not null default clock_timestamp(),
  left_at       timestamptz,             -- null while they hold a place in the room
  unique (id, room_id)
);

create unique index one_color_each    on players (room_id, color_slot)       where left_at is null;
create unique index one_avatar_each   on players (room_id, avatar_id)        where left_at is null;
create unique index one_nickname_each on players (room_id, lower(nickname))  where left_at is null;
create unique index one_place_each    on players (room_id, token_hash)       where left_at is null;

alter table rooms add constraint host_is_in_the_room
  foreign key (host_id, id) references players (id, room_id) deferrable initially deferred;

create index rooms_empty on rooms (empty_since) where empty_since is not null and status <> 'closed';

-- ---------- Games ----------

-- Settings are copied onto each game, so changing the room later never rewrites a past result
create table games (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid not null references rooms (id) on delete cascade,
  round         integer not null check (round > 0),
  mode          text not null check (mode in ('race', 'coop')),
  theme_id      text not null references themes (id),
  size          smallint not null,
  letters       text not null check (letters ~ '^[A-Z]+$'),   -- the grid, row by row
  status        text not null default 'playing' check (status in ('playing', 'finished')),
  starts_at     timestamptz not null,                         -- after the 3-2-1 countdown
  ends_at       timestamptz not null check (ends_at > starts_at),
  finished_at   timestamptz,
  end_reason    text check (end_reason in ('all_found', 'time_up', 'abandoned')),
  unique (room_id, round),
  check (char_length(letters) = size * size),
  check ((status = 'finished') = (finished_at is not null and end_reason is not null))
);

create unique index one_game_at_a_time on games (room_id) where status = 'playing';
create index games_due on games (ends_at) where status = 'playing';

-- Everyone who took part, as they looked at the time
create table game_players (
  game_id       uuid not null references games (id) on delete cascade,
  player_id     uuid not null references players (id) on delete cascade,
  nickname      text not null,
  avatar_id     text not null references avatars (id),
  color_slot    smallint not null references player_colors (slot),
  joined_at     timestamptz not null default clock_timestamp(),
  primary key (game_id, player_id)
);
create index game_players_player on game_players (player_id);

-- The hidden words. The finder is stored here, so a word can only ever have one
create table game_words (
  id            bigint generated always as identity primary key,
  game_id       uuid not null references games (id) on delete cascade,
  text          text not null,
  row_start     smallint not null,
  col_start     smallint not null,
  row_step      smallint not null check (row_step in (-1, 0, 1)),
  col_step      smallint not null check (col_step in (0, 1)),
  found_by      uuid,
  found_at      timestamptz,
  unique (game_id, text),
  check (row_step <> 0 or col_step <> 0),
  check ((found_by is null) = (found_at is null)),
  foreign key (game_id, found_by) references game_players (game_id, player_id)
);

-- ---------- What the screens read ----------

-- The word list on the left. A word's place stays null until it is found or the game is over
create view game_word_list with (security_invoker = true) as
select w.game_id, w.text, w.found_by, p.nickname as found_by_name, w.found_at,
       case when shown then w.row_start end as row_start, case when shown then w.col_start end as col_start,
       case when shown then w.row_step end  as row_step,  case when shown then w.col_step end  as col_step
from game_words w
join games g on g.id = w.game_id
left join game_players p on p.game_id = w.game_id and p.player_id = w.found_by
cross join lateral (select w.found_by is not null or g.status = 'finished' as shown) s;

-- The standings on the right and the leaderboard. Equal scores share a place
create view game_standings with (security_invoker = true) as
select gp.game_id, gp.player_id, gp.nickname, gp.avatar_id, gp.color_slot, c.hex as color,
       count(w.id)::int as words_found,
       coalesce(array_agg(w.text order by w.found_at, w.id) filter (where w.id is not null), '{}') as words,
       rank() over (partition by gp.game_id order by count(w.id) desc)::int as place,
       gp.joined_at
from game_players gp
join player_colors c on c.slot = gp.color_slot
left join game_words w on w.game_id = gp.game_id and w.found_by = gp.player_id
group by gp.game_id, gp.player_id, c.hex;

-- One row per finished game for the results page.
-- Race: everyone in first place wins, if they found a word. Co-op: the team wins by finding every word
create view game_results with (security_invoker = true) as
select g.id as game_id, g.room_id, g.round, g.mode, g.end_reason, t.words_total, t.words_found, t.words_missed,
       case when g.mode = 'coop' then t.words_found = t.words_total end as team_won,
       case when g.mode = 'race' then coalesce((
         select array_agg(s.nickname order by s.joined_at) from game_standings s
         where s.game_id = g.id and s.place = 1 and s.words_found > 0), '{}') end as winners
from games g
cross join lateral (
  select count(*)::int as words_total, count(found_by)::int as words_found,
         coalesce(array_agg(text order by text) filter (where found_by is null), '{}') as words_missed
  from game_words where game_id = g.id
) t
where g.status = 'finished';

alter table themes        enable row level security;
alter table words         enable row level security;
alter table grid_sizes    enable row level security;
alter table avatars       enable row level security;
alter table player_colors enable row level security;
alter table rooms         enable row level security;
alter table players       enable row level security;
alter table games         enable row level security;
alter table game_players  enable row level security;
alter table game_words    enable row level security;
insert into schema_migrations (name) values ('001_tables.sql');

-- ===== 002_rules.sql =====
-- Inkling: the game's rules, as functions the server calls.
-- Every function locks the room or game it changes, so two requests at once are handled one after the other.
-- A broken rule raises an exception whose message is a short code, such as 'room_full'.

create function hash_token(p_token text) returns bytea
language sql immutable strict as $$ select sha256(convert_to(p_token, 'UTF8')) $$;

-- Six characters without look-alikes (no 0, 1, i, l, o)
create function new_room_code() returns text language plpgsql as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  bytes bytea; code_ text;
begin
  loop
    bytes := sha256(uuid_send(gen_random_uuid()));
    select string_agg(substr(alphabet, get_byte(bytes, i) % 31 + 1, 1), '' order by i) into code_ from generate_series(0, 5) i;
    exit when not exists (select 1 from rooms where code = code_);
  end loop;
  return code_;
end $$;

-- "Sam", then "Sam 2", "Sam 3"
create function free_nickname(p_room uuid, p_nickname text) returns text language plpgsql stable as $$
declare base text := left(btrim(p_nickname), 16); try text; n int := 1;
begin
  if coalesce(base, '') = '' then raise exception 'nickname_missing'; end if;
  base := btrim(base); try := base;
  while exists (select 1 from players where room_id = p_room and left_at is null and lower(nickname) = lower(try)) loop
    n := n + 1; try := btrim(left(base, 14)) || ' ' || n;
  end loop;
  return try;
end $$;

-- Is this really that player? Check it before acting on a player id sent by a browser
create function is_player(p_player uuid, p_token text) returns boolean
language sql stable as $$
  select exists (select 1 from players where id = p_player and left_at is null and token_hash = hash_token(p_token))
$$;

create function create_room(p_nickname text, p_avatar text, p_token text, p_mode text, p_theme text, p_grid text, p_time_limit int)
returns table (room_id uuid, room_code text, player_id uuid) language plpgsql as $$
declare r uuid; p uuid; c text := new_room_code();
begin
  if coalesce(p_token, '') = '' then raise exception 'token_missing'; end if;
  insert into rooms (code, mode, theme_id, grid_id, time_limit) values (c, p_mode, p_theme, p_grid, p_time_limit) returning id into r;
  insert into players (room_id, nickname, avatar_id, color_slot, token_hash)
    values (r, free_nickname(r, p_nickname), p_avatar, 0, hash_token(p_token)) returning id into p;
  update rooms set host_id = p where id = r;
  return query select r, c, p;
end $$;

-- Joins, or puts someone who lost connection straight back in their place
create function join_room(p_code text, p_nickname text, p_avatar text, p_token text) returns uuid language plpgsql as $$
declare r rooms; g uuid; p players; pic text; slot_ smallint;
begin
  if coalesce(p_token, '') = '' then raise exception 'token_missing'; end if;
  select * into r from rooms where code = lower(p_code) for update;
  if not found then raise exception 'room_not_found'; end if;
  if r.status = 'closed' then raise exception 'room_closed'; end if;

  update players set is_connected = true where room_id = r.id and left_at is null and token_hash = hash_token(p_token) returning * into p;
  if found then update rooms set empty_since = null where id = r.id; return p.id; end if;

  if (select count(*) from players where room_id = r.id and left_at is null) >= 8 then raise exception 'room_full'; end if;
  select id into g from games where room_id = r.id and status = 'playing';

  -- The picture they chose, or the first free one if someone already has it
  select a.id into pic from avatars a
    where not exists (select 1 from players x where x.room_id = r.id and x.left_at is null and x.avatar_id = a.id)
    order by (a.id = p_avatar) desc, a.sort_order limit 1;
  -- The next free color. Red goes last, and a color already on the grid is avoided while another is free
  select c.slot into slot_ from player_colors c
    where not exists (select 1 from players x where x.room_id = r.id and x.left_at is null and x.color_slot = c.slot)
    order by exists (select 1 from game_players gp where gp.game_id = g and gp.color_slot = c.slot), c.slot = 0, c.slot limit 1;

  insert into players (room_id, nickname, avatar_id, color_slot, token_hash)
    values (r.id, free_nickname(r.id, p_nickname), pic, slot_, hash_token(p_token)) returning * into p;
  update rooms set empty_since = null, host_id = coalesce(host_id, p.id) where id = r.id;
  -- Joining late is fine: they start on zero
  if g is not null then
    insert into game_players (game_id, player_id, nickname, avatar_id, color_slot) values (g, p.id, p.nickname, p.avatar_id, p.color_slot);
  end if;
  return p.id;
end $$;

-- Call when a browser connects or drops. The place, color and finds are kept
create function set_connected(p_player uuid, p_connected boolean) returns void language plpgsql as $$
declare r uuid;
begin
  select room_id into r from players where id = p_player and left_at is null;
  if not found then return; end if;
  perform 1 from rooms where id = r for update;
  update players set is_connected = p_connected where id = p_player;
  update rooms set empty_since = case
      when exists (select 1 from players where room_id = r and left_at is null and is_connected) then null
      else coalesce(empty_since, now()) end where id = r;
end $$;

-- Leaving for good. If the host goes, whoever has been here longest takes over
create function leave_room(p_player uuid) returns void language plpgsql as $$
declare r uuid;
begin
  select room_id into r from players where id = p_player and left_at is null;
  if not found then return; end if;
  perform 1 from rooms where id = r for update;
  update players set left_at = now(), is_connected = false where id = p_player;
  update rooms set host_id = (select id from players where room_id = r and left_at is null order by is_connected desc, joined_at limit 1)
    where id = r and host_id = p_player;
  update rooms set empty_since = coalesce(empty_since, now())
    where id = r and not exists (select 1 from players where room_id = r and left_at is null and is_connected);
end $$;

create function room_for_host(p_host uuid) returns rooms language plpgsql as $$
declare r rooms;
begin
  select * into r from rooms where host_id = p_host for update;
  if not found then raise exception 'not_the_host'; end if;
  if r.status = 'closed' then raise exception 'room_closed'; end if;
  return r;
end $$;

create function change_settings(p_host uuid, p_mode text, p_theme text, p_grid text, p_time_limit int) returns void language plpgsql as $$
declare r rooms := room_for_host(p_host);
begin
  if r.status = 'playing' then raise exception 'game_running'; end if;
  update rooms set mode = p_mode, theme_id = p_theme, grid_id = p_grid, time_limit = p_time_limit where id = r.id;
end $$;

-- Words for the next grid: ones this room has not had yet come first
create function pick_words(p_room uuid) returns setof text language sql volatile as $$
  select w.text from rooms r join grid_sizes s on s.id = r.grid_id join words w on w.theme_id = r.theme_id and w.is_active
  where r.id = p_room
  order by (select count(*) from game_words gw join games g on g.id = gw.game_id where g.room_id = r.id and gw.text = w.text), random()
  limit (select s2.word_count from rooms r2 join grid_sizes s2 on s2.id = r2.grid_id where r2.id = p_room)
$$;

-- The server builds the grid with buildBoard() and hands it over; it is checked here before anyone sees it.
-- p_words is the array buildBoard returns: [{ "text": "TIGER", "r": 4, "c": 10, "dr": 1, "dc": 0 }, ...]
create function start_game(p_host uuid, p_letters text, p_words jsonb, p_countdown interval default '3 seconds') returns uuid language plpgsql as $$
declare r rooms := room_for_host(p_host); s grid_sizes; g uuid; w record; n int; last_r int; last_c int; spelled text;
begin
  if r.status = 'playing' then raise exception 'game_running'; end if;
  if (select count(*) from players where room_id = r.id and left_at is null and is_connected) < 2 then raise exception 'need_two_players'; end if;
  select * into s from grid_sizes where id = r.grid_id;
  if p_letters !~ '^[A-Z]+$' or char_length(p_letters) <> s.size * s.size then raise exception 'bad_grid'; end if;
  if jsonb_array_length(p_words) <> s.word_count then raise exception 'bad_word_count'; end if;

  insert into games (room_id, round, mode, theme_id, size, letters, starts_at, ends_at)
    select r.id, coalesce(max(round), 0) + 1, r.mode, r.theme_id, s.size, p_letters, now() + p_countdown, now() + p_countdown + make_interval(secs => r.time_limit)
    from games where room_id = r.id returning id into g;
  for w in select * from jsonb_to_recordset(p_words) as x(text text, r int, c int, dr int, dc int) loop
    if not exists (select 1 from words where theme_id = r.theme_id and words.text = w.text) then raise exception 'unknown_word: %', w.text; end if;
    n := char_length(w.text) - 1; last_r := w.r + w.dr * n; last_c := w.c + w.dc * n;
    if least(w.r, w.c, last_r, last_c) < 0 or greatest(w.r, w.c, last_r, last_c) >= s.size then raise exception 'word_off_grid: %', w.text; end if;
    select string_agg(substr(p_letters, (w.r + w.dr * i) * s.size + w.c + w.dc * i + 1, 1), '' order by i) into spelled from generate_series(0, n) i;
    if spelled <> w.text then raise exception 'word_not_in_grid: %', w.text; end if;
    insert into game_words (game_id, text, row_start, col_start, row_step, col_step) values (g, w.text, w.r, w.c, w.dr, w.dc);
  end loop;
  insert into game_players (game_id, player_id, nickname, avatar_id, color_slot, joined_at)
    select g, id, nickname, avatar_id, color_slot, joined_at from players where room_id = r.id and left_at is null;
  update rooms set status = 'playing' where id = r.id;
  return g;
end $$;

create function finish_game(p_game uuid, p_reason text) returns void language plpgsql as $$
begin
  update games set status = 'finished', finished_at = now(), end_reason = p_reason where id = p_game and status = 'playing';
  if found then update rooms set status = 'results' where id = (select room_id from games where id = p_game) and status = 'playing'; end if;
end $$;

-- A player let go of a drag that ran from one cell to another. Either direction counts.
-- outcome: found | taken | no_word | not_started | too_late
create function claim_word(p_game uuid, p_player uuid, p_from_row int, p_from_col int, p_to_row int, p_to_col int)
returns table (outcome text, word text, found_by uuid, words_left int) language plpgsql as $$
#variable_conflict use_column
declare g games; w game_words; left_ int;
begin
  -- Room before game, the same order as everything else, so two requests can never wait on each other
  perform 1 from rooms where id = (select room_id from games where id = p_game) for update;
  select * into g from games where id = p_game for update;
  if not found then raise exception 'game_not_found'; end if;
  if not exists (select 1 from game_players gp join players p on p.id = gp.player_id
                 where gp.game_id = p_game and gp.player_id = p_player and p.left_at is null) then raise exception 'not_in_this_game'; end if;
  select count(*)::int into left_ from game_words where game_id = p_game and found_by is null;
  if g.status = 'finished' then return query select 'too_late', null::text, null::uuid, left_; return; end if;
  if clock_timestamp() < g.starts_at then return query select 'not_started', null::text, null::uuid, left_; return; end if;
  if clock_timestamp() >= g.ends_at then
    perform finish_game(p_game, 'time_up');
    return query select 'too_late', null::text, null::uuid, left_; return;
  end if;

  select x.* into w from game_words x
    cross join lateral (select x.row_start + x.row_step * (char_length(x.text) - 1) as r2, x.col_start + x.col_step * (char_length(x.text) - 1) as c2) e
    where x.game_id = p_game and ((x.row_start, x.col_start, e.r2, e.c2) = (p_from_row, p_from_col, p_to_row, p_to_col)
                               or (e.r2, e.c2, x.row_start, x.col_start) = (p_from_row, p_from_col, p_to_row, p_to_col));
  if not found then return query select 'no_word', null::text, null::uuid, left_; return; end if;
  if w.found_by is not null then return query select 'taken', w.text, w.found_by, left_; return; end if;

  update game_words set found_by = p_player, found_at = clock_timestamp() where id = w.id;
  if left_ = 1 then perform finish_game(p_game, 'all_found'); end if;
  return query select 'found', w.text, p_player, left_ - 1;
end $$;

-- Back to the lobby with the same people, link and settings
create function play_again(p_host uuid) returns void language plpgsql as $$
declare r rooms := room_for_host(p_host);
begin
  if r.status = 'playing' then raise exception 'game_running'; end if;
  update rooms set status = 'lobby' where id = r.id;
end $$;

-- Run every few seconds: ends games whose time is up, and closes rooms that have been empty for 10 minutes
create function tidy_up() returns table (games_ended int, rooms_closed int) language plpgsql as $$
declare g record; r record; a int := 0; b int := 0;
begin
  for g in select id, room_id from games where status = 'playing' and ends_at <= clock_timestamp() loop
    perform 1 from rooms where id = g.room_id for update;
    perform finish_game(g.id, 'time_up'); a := a + 1;
  end loop;
  for r in select id from rooms where status <> 'closed' and empty_since < now() - interval '10 minutes' for update skip locked loop
    perform finish_game(id, 'abandoned') from games where room_id = r.id and status = 'playing';
    update rooms set status = 'closed' where id = r.id; b := b + 1;
  end loop;
  return query select a, b;
end $$;

-- Nobody but the server's own database user may call these
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = current_schema()::regnamespace
    and p.proname in ('hash_token','new_room_code','free_nickname','is_player','create_room','join_room','set_connected','leave_room','room_for_host',
                      'change_settings','pick_words','start_game','finish_game','claim_word','play_again','tidy_up')
  loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon, authenticated', f); end if;
  end loop;
end $$;
insert into schema_migrations (name) values ('002_rules.sql');

-- ===== 003_starter_data.sql =====
-- Inkling: starter data. The words match src/data/words.json; a test checks that they stay the same.

insert into themes (id, name, sort_order) values
  ('animals', 'Animals', 1),
  ('food', 'Food', 2),
  ('ocean', 'Ocean', 3),
  ('space', 'Space', 4),
  ('sports', 'Sports', 5),
  ('music', 'Music', 6),
  ('nature', 'Nature', 7),
  ('travel', 'Travel', 8);

insert into grid_sizes (id, name, size, word_count) values
  ('s', 'Small', 10, 8),
  ('m', 'Medium', 12, 12),
  ('l', 'Large', 15, 18);

insert into avatars (id, label, file, sort_order) values
  ('cap', 'Green cap', 'avatars/cap.png', 1),
  ('curls', 'Curly hair', 'avatars/curls.png', 2),
  ('bun', 'Hair in a bun', 'avatars/bun.png', 3),
  ('specs', 'Glasses and beard', 'avatars/specs.png', 4),
  ('phones', 'Headphones', 'avatars/phones.png', 5),
  ('scarf', 'Teal headscarf', 'avatars/scarf.png', 6),
  ('beanie', 'Yellow beanie', 'avatars/beanie.png', 7),
  ('waves', 'Long red hair', 'avatars/waves.png', 8);

insert into player_colors (slot, name, hex, text_hex) values
  (0, 'Ketchup red', '#d92818', '#ffffff'),
  (1, 'Yellow', '#ffe600', '#151515'),
  (2, 'Green', '#3df06a', '#151515'),
  (3, 'Blue', '#46c2ff', '#151515'),
  (4, 'Pink', '#ff7ad1', '#151515'),
  (5, 'Orange', '#ffa02e', '#151515'),
  (6, 'Purple', '#bd93ff', '#151515'),
  (7, 'Turquoise', '#35e3cf', '#151515');

insert into words (theme_id, text) select 'animals', unnest(array[
  'TIGER', 'OTTER', 'PANDA', 'ZEBRA', 'CAMEL', 'HORSE', 'KOALA', 'RABBIT', 'FALCON',
  'LIZARD', 'MONKEY', 'TURTLE', 'BEAVER', 'GIRAFFE', 'PENGUIN', 'DOLPHIN', 'GOOSE', 'LLAMA']);
insert into words (theme_id, text) select 'food', unnest(array[
  'BREAD', 'MANGO', 'PASTA', 'OLIVE', 'CHEESE', 'TOMATO', 'PEPPER', 'WAFFLE', 'COOKIE',
  'NOODLE', 'CARROT', 'BANANA', 'MUFFIN', 'PICKLE', 'HONEY', 'SALAD', 'CURRY', 'LEMON']);
insert into words (theme_id, text) select 'ocean', unnest(array[
  'CORAL', 'WHALE', 'SQUID', 'SHELL', 'LAGOON', 'ANCHOR', 'SHRIMP', 'PLANKTON', 'OYSTER',
  'TIDE', 'URCHIN', 'DOLPHIN', 'SEAWEED', 'REEF', 'WAVE', 'ISLAND', 'SAILOR', 'TURTLE']);
insert into words (theme_id, text) select 'space', unnest(array[
  'COMET', 'ORBIT', 'SOLAR', 'LUNAR', 'PLANET', 'ROCKET', 'GALAXY', 'SATURN', 'NEBULA',
  'METEOR', 'CRATER', 'ECLIPSE', 'GRAVITY', 'STAR', 'VENUS', 'COSMOS', 'PROBE', 'DUST']);
insert into words (theme_id, text) select 'sports', unnest(array[
  'RUGBY', 'SERVE', 'RELAY', 'SCORE', 'TENNIS', 'SOCCER', 'HOCKEY', 'SPRINT', 'REFEREE',
  'TROPHY', 'BOXING', 'KARATE', 'GOLF', 'SKATE', 'JERSEY', 'COACH', 'VAULT', 'PADDLE']);
insert into words (theme_id, text) select 'music', unnest(array[
  'PIANO', 'CHORD', 'TEMPO', 'DRUMS', 'GUITAR', 'VIOLIN', 'MELODY', 'RHYTHM', 'CHORUS',
  'TRUMPET', 'BALLAD', 'CELLO', 'FLUTE', 'SINGER', 'OCTAVE', 'LYRIC', 'BANJO', 'TUNE']);
insert into words (theme_id, text) select 'nature', unnest(array[
  'RIVER', 'MAPLE', 'STORM', 'CLIFF', 'FOREST', 'MEADOW', 'CANYON', 'BREEZE', 'PEBBLE',
  'VALLEY', 'GLACIER', 'THUNDER', 'FERN', 'MOSS', 'ORCHID', 'DESERT', 'CREEK', 'POND']);
insert into words (theme_id, text) select 'travel', unnest(array[
  'HOTEL', 'TRAIN', 'BEACH', 'ROUTE', 'TICKET', 'PASSPORT', 'AIRPORT', 'LUGGAGE', 'CAMERA',
  'HARBOR', 'FERRY', 'MUSEUM', 'GUIDE', 'CABIN', 'TAXI', 'VOYAGE', 'HOSTEL', 'COMPASS']);
insert into schema_migrations (name) values ('003_starter_data.sql');

-- ===== 004_live_server.sql =====
-- Inkling: what the live server needs on top of 002: closing a room, people who are gone for a while,
-- starting again after a restart, and nicknames that can be seen.

-- ---------- Nicknames ----------

-- Drops characters nobody can see and turns every kind of blank into one space. src/lib/nickname.js does the same
-- in the browser; a test fails if they differ
create function clean_nickname(p_nickname text) returns text language sql immutable as $$
  select btrim(left(btrim(regexp_replace(regexp_replace(coalesce(p_nickname, ''),
    '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\U000E0000-\U000E0FFF]', '', 'g'),
    '[\u0001-\u0020\u007F-\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\u3000]+', ' ', 'g')), 16))
$$;

-- As in 002, but the name is cleaned first
create or replace function free_nickname(p_room uuid, p_nickname text) returns text language plpgsql stable as $$
declare base text := clean_nickname(p_nickname); try text; n int := 1;
begin
  if base = '' then raise exception 'nickname_missing'; end if;
  try := base;
  while exists (select 1 from players where room_id = p_room and left_at is null and lower(nickname) = lower(try)) loop
    n := n + 1; try := btrim(left(base, 14)) || ' ' || n;
  end loop;
  return try;
end $$;

-- ---------- Who is here ----------

-- Since when someone has been disconnected. A trigger keeps it, so no function can forget to
alter table players add column gone_since timestamptz;
update players set gone_since = now() where not is_connected;

create function note_absence() returns trigger language plpgsql as $$
begin
  if new.is_connected then new.gone_since := null;
  elsif old.is_connected then new.gone_since := clock_timestamp(); end if;
  return new;
end $$;
create trigger players_absence before update of is_connected on players for each row execute function note_absence();

-- The player this browser already is in a room, or null
create function find_player(p_room uuid, p_token text) returns uuid language sql stable as $$
  select id from players where room_id = p_room and left_at is null and token_hash = hash_token(p_token)
$$;

-- Run once when the server starts: nobody can be connected to a server that was not running
create function reset_connections() returns void language plpgsql as $$
begin
  update players set is_connected = false where is_connected;
  update rooms set empty_since = now() where empty_since is null and status <> 'closed';
end $$;

-- Run every few seconds. Only rooms where somebody else is connected are touched, because a host alone in the lobby
-- may be in another app sending the link.
-- Lobby: someone gone this long loses their place. Game and results: they keep it, but a host hands over.
-- Returns the rooms that changed
create function release_absent(p_after interval default '1 minute') returns setof uuid language plpgsql as $$
declare r rooms; one uuid; p uuid; changed boolean; late timestamptz := clock_timestamp() - p_after;
begin
  for one in select x.id from rooms x where x.status <> 'closed'
    and exists (select 1 from players where room_id = x.id and left_at is null and is_connected)
    and exists (select 1 from players where room_id = x.id and left_at is null and gone_since <= late)
  loop
    changed := false;
    select * into r from rooms where id = one for update;
    if r.status = 'closed' or not exists (select 1 from players where room_id = one and left_at is null and is_connected) then continue; end if;
    if r.status = 'lobby' then
      for p in select id from players where room_id = one and left_at is null and gone_since <= late loop
        perform leave_room(p); changed := true;
      end loop;
    elsif exists (select 1 from players where id = r.host_id and gone_since <= late) then
      update rooms set host_id = (select id from players where room_id = one and left_at is null and is_connected order by joined_at limit 1) where id = one;
      changed := true;
    end if;
    if changed then return next one; end if;
  end loop;
end $$;

-- The host cancels: the room closes for everyone and its link stops working
create function close_room(p_host uuid) returns void language plpgsql as $$
declare r rooms := room_for_host(p_host);
begin
  perform finish_game(id, 'abandoned') from games where room_id = r.id and status = 'playing';
  update rooms set status = 'closed' where id = r.id;
end $$;

-- Nobody but the server's own database user may call these
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = current_schema()::regnamespace
    and p.proname in ('clean_nickname','free_nickname','note_absence','find_player','reset_connections','release_absent','close_room')
  loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon, authenticated', f); end if;
  end loop;
end $$;
insert into schema_migrations (name) values ('004_live_server.sql');
commit;
