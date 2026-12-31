-- ============================================================
-- Ginvitational: how many people use the app
-- ============================================================
-- One new table and two functions. Does not touch players, scores,
-- groups, games or matches. Safe to run more than once.
--
-- Counts phones, not people: each phone makes up a random id for itself
-- and sends it at most once a day for each side of the app it opens. No
-- names, scores, matches or locations are stored. Nobody can read the
-- table with the public key; the only thing that comes out is totals.
-- Rows are deleted after 400 days.
-- ============================================================

create table if not exists app_usage (
  day date not null,
  phone uuid not null,
  area text not null check (area in ('quick', 'tournament')),
  primary key (day, phone, area)
);

alter table app_usage enable row level security;
revoke all on app_usage from anon, authenticated;

-- "This phone opened this side of the app today." Days follow the club's clock (Eastern).
create or replace function app_usage_log(p_phone uuid, p_area text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'America/New_York')::date;
begin
  if p_phone is null or p_area is null or p_area not in ('quick', 'tournament') then
    raise exception 'That is not a valid visit';
  end if;
  -- a sensible ceiling, so nobody can fill the table up
  if (select count(*) from app_usage where day = today) >= 5000 then
    return;
  end if;
  delete from app_usage where day < today - 400;
  insert into app_usage (day, phone, area) values (today, p_phone, p_area) on conflict do nothing;
end;
$$;

-- Totals only: different phones today, in the last 7 days and in the last 30 days.
create or replace function app_usage_summary()
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  with t as (select (now() at time zone 'America/New_York')::date as today),
  spans(name, days) as (values ('today', 1), ('week', 7), ('month', 30))
  select jsonb_object_agg(s.name, (
    select jsonb_build_object(
      'phones', count(distinct u.phone),
      'quick', count(distinct u.phone) filter (where u.area = 'quick'),
      'tournament', count(distinct u.phone) filter (where u.area = 'tournament')
    )
    from app_usage u
    where u.day > t.today - s.days and u.day <= t.today
  ))
  from spans s, t;
$$;

grant execute on function app_usage_log(uuid, text) to anon, authenticated;
grant execute on function app_usage_summary() to anon, authenticated;
