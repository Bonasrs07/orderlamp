-- Counts live answers per day, so the demo stops calling the AI model before the free allowance ends.
-- Questions are not stored: only their number.
create table daily_usage (
  day      text primary key,
  answers  integer not null check (answers >= 0)
) strict;
