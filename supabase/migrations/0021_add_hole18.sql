-- ============================================================
-- Ginvitational: which 18th green the tournament plays
-- ============================================================
-- Adds one setting to app_settings: "upper" (par 5, the default
-- when empty) or "lower" (par 4). Quick Match saves its own
-- choice with each match, so it needs nothing here.
-- Safe to run more than once.
-- ============================================================

alter table app_settings add column if not exists hole18 text check (hole18 in ('upper', 'lower'));
