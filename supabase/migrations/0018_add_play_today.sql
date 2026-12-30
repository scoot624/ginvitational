-- The "Play Today" side of the homepage: its tab name, heading, line underneath, logo and which side opens first,
-- all kept together in one column. Blank means the built-in default. Safe to run more than once.
alter table app_settings add column if not exists play_today jsonb;
