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
