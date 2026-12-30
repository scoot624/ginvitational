-- ============================================================
-- Ginvitational: a hand press in "Auto" Quick Matches
-- ============================================================
-- "Auto" matches can now also call a press on the last hole of a bet
-- (the 9th and 18th), so the database has to accept it. This replaces
-- one function from 0017; nothing else changes. Needs 0017 first.
-- Safe to run more than once.
-- ============================================================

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
  if coalesce(cfg ->> 'presses', 'off') not in ('manual', 'auto') then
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
