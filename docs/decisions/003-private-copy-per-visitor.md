# 3. One restaurant, one private copy per visitor

**Context.** A public demo with shared data soon shows what strangers typed. Real multi-company support would add screens that prove little here.

**Decision.** Each visitor gets a copy of a dinner service already in progress. The tables are shared and read-only, and so are the five weeks of past sales, which were made up once. Menu, stock and everything that happens tonight belong to the copy, so a visitor can change prices without anyone else seeing it. A small private Worker removes old copies once a day. It also counts changes per address, because Pages has neither a timer nor a rate limit.

**Cost.** Each copy writes its own menu and stock rows when it starts. Two people cannot see the same table from two devices. Changing roles in the same browser covers that part of the story.
