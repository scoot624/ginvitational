-- ============================================================
-- Ginvitational: Quick Match presses
-- ============================================================
-- Adds a list of presses to a Quick Match and two functions to add or
-- cancel one. Needs 0016 (Quick Match) to have been run first.
-- Does not touch anything the tournament uses. Safe to run more than once.
--
-- Only matches set up with "Press when you want" keep a list of presses here;
-- "Auto-press at 2 down" is worked out from the scores and stores nothing.
-- A press looks like {"id":"front@5","of":"front","from":5,"by":"b"}:
--   of    the bet it was pressed from ("front", "back", "overall", or another press's id)
--   from  the hole the press starts on (1 to 18)
--   by    the side that pressed ("a" or "b")
-- ============================================================

alter table quick_matches add column if not exists presses jsonb not null default '[]'::jsonb;

-- Add a press. Returns the match's whole list of presses. Adding one that is already there changes nothing.
create or replace function quick_match_add_press(p_id uuid, p_press jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cur jsonb;
  cfg jsonb;
  pid text;
begin
  if jsonb_typeof(p_press) is distinct from 'object' then
    raise exception 'That is not a valid press';
  end if;
  pid := p_press ->> 'id';
  if pid is null or length(pid) > 80 or coalesce(length(p_press ->> 'of'), 100) > 80 then
    raise exception 'That is not a valid press';
  end if;
  if jsonb_typeof(p_press -> 'from') is distinct from 'number' then
    raise exception 'That is not a valid press';
  end if;
  if (p_press ->> 'from')::numeric <> trunc((p_press ->> 'from')::numeric)
     or (p_press ->> 'from')::numeric not between 1 and 18 then
    raise exception 'That is not a valid press';
  end if;
  if coalesce(p_press ->> 'by', '') not in ('a', 'b') then
    raise exception 'That is not a valid press';
  end if;

  select presses, config
    into cur, cfg
  from quick_matches
  where id = p_id and created_at > now() - interval '3 days'
  for update;

  if cur is null then
    raise exception 'Match not found';
  end if;
  if cfg ->> 'presses' is distinct from 'manual' then
    raise exception 'This match was not set up for manual presses';
  end if;

  if exists (select 1 from jsonb_array_elements(cur) e where e ->> 'id' = pid) then
    return cur;
  end if;
  if jsonb_array_length(cur) >= 20 then
    raise exception 'That is a lot of presses';
  end if;

  cur := cur || jsonb_build_array(jsonb_build_object(
    'id', pid,
    'of', p_press ->> 'of',
    'from', (p_press ->> 'from')::int,
    'by', p_press ->> 'by'
  ));
  update quick_matches set presses = cur, updated_at = now() where id = p_id;
  return cur;
end;
$$;

-- Cancel a press (and any press made from it). Returns the match's list of presses.
create or replace function quick_match_remove_press(p_id uuid, p_press_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cur jsonb;
begin
  select presses
    into cur
  from quick_matches
  where id = p_id and created_at > now() - interval '3 days'
  for update;

  if cur is null then
    raise exception 'Match not found';
  end if;

  select coalesce(jsonb_agg(t.e order by t.n), '[]'::jsonb)
    into cur
  from jsonb_array_elements(cur) with ordinality as t(e, n)
  where (t.e ->> 'id') <> p_press_id
    and left(t.e ->> 'id', length(p_press_id) + 1) <> (p_press_id || '@');

  update quick_matches set presses = cur, updated_at = now() where id = p_id;
  return cur;
end;
$$;

grant execute on function quick_match_add_press(uuid, jsonb) to anon, authenticated;
grant execute on function quick_match_remove_press(uuid, text) to anon, authenticated;
