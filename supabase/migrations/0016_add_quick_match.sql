-- ============================================================
-- Ginvitational: Quick Match (everyday casual matches, no accounts)
-- ============================================================
-- One new table plus four functions. Does not touch players, scores,
-- groups, games or anything else the tournament uses.
-- Safe to run more than once.
--
-- Privacy: the table has row level security switched on and NO policies, so
-- nobody can read, list or change it directly with the public key. The only
-- way in is through the four functions below, and every one of them needs
-- the match's own id (a long random id that lives only in the match's link
-- and QR code). There is no way to list matches. Matches delete themselves
-- 3 days after they were made (each new match sweeps out the old ones).
-- ============================================================

create table if not exists quick_matches (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- e.g. {"format":"nassau","perSide":2,"handicapMode":"off_lowest","startHole":1}
  config jsonb not null,
  -- e.g. [{"name":"Scott J","handicap":8,"side":"a"}, ...] in order; a player is addressed by its position (0, 1, ...)
  players jsonb not null,
  -- e.g. {"0":{"1":4,"2":5},"1":{"1":5}}  =  player position -> hole -> gross score
  scores jsonb not null default '{}'::jsonb
);

alter table quick_matches enable row level security;
revoke all on quick_matches from anon, authenticated;

-- Start a match. Returns its id.
create or replace function quick_match_create(p_config jsonb, p_players jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if jsonb_typeof(p_players) is distinct from 'array' or jsonb_array_length(p_players) not in (2, 4) then
    raise exception 'A quick match needs 2 or 4 players';
  end if;
  if length(p_players::text) > 4000 or length(p_config::text) > 1000 then
    raise exception 'That match is too big';
  end if;

  delete from quick_matches where created_at < now() - interval '3 days';

  insert into quick_matches (config, players)
  values (p_config, p_players)
  returning id into new_id;

  return new_id;
end;
$$;

-- Read one match by its id (null if it does not exist or has expired).
create or replace function quick_match_get(p_id uuid)
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select to_jsonb(q)
  from quick_matches q
  where q.id = p_id
    and q.created_at > now() - interval '3 days';
$$;

-- Save one hole's scores. p_scores looks like {"0":4,"1":5,"2":null}: a number sets that
-- player's score for the hole, null clears it. Players not mentioned are left alone.
-- Returns the match's whole scores object.
create or replace function quick_match_save_hole(p_id uuid, p_hole int, p_scores jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
  k text;
  v jsonb;
  cur jsonb;
begin
  if p_hole is null or p_hole < 1 or p_hole > 18 then
    raise exception 'The hole must be 1 to 18';
  end if;
  if jsonb_typeof(p_scores) is distinct from 'object' then
    raise exception 'Scores must be an object';
  end if;

  select jsonb_array_length(players), scores
    into n, cur
  from quick_matches
  where id = p_id and created_at > now() - interval '3 days'
  for update;

  if n is null then
    raise exception 'Match not found';
  end if;

  for k, v in select key, value from jsonb_each(p_scores) loop
    if k !~ '^[0-9]+$' or k::int >= n then
      raise exception 'Unknown player %', k;
    end if;
    if jsonb_typeof(v) = 'null' then
      cur := cur #- array[k, p_hole::text];
    elsif jsonb_typeof(v) = 'number' and (v::text)::numeric = trunc((v::text)::numeric) and (v::text)::numeric between 1 and 30 then
      cur := jsonb_set(cur, array[k], coalesce(cur -> k, '{}'::jsonb), true);
      cur := jsonb_set(cur, array[k, p_hole::text], v, true);
    else
      raise exception 'A score must be a whole number from 1 to 30';
    end if;
  end loop;

  update quick_matches set scores = cur, updated_at = now() where id = p_id;
  return cur;
end;
$$;

-- Delete a match now (the "Delete this match" button).
create or replace function quick_match_delete(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from quick_matches where id = p_id;
$$;

grant execute on function quick_match_create(jsonb, jsonb) to anon, authenticated;
grant execute on function quick_match_get(uuid) to anon, authenticated;
grant execute on function quick_match_save_hole(uuid, int, jsonb) to anon, authenticated;
grant execute on function quick_match_delete(uuid) to anon, authenticated;
