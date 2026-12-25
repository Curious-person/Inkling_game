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
