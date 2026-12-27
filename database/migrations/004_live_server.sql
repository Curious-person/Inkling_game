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
