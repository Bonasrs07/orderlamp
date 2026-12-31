# 1. One codebase, on Cloudflare and in Docker

**Context.** The demo has to be free to host and open from a link, and anyone should be able to run it with one command. Containers on Cloudflare need a paid plan.

**Decision.** The same NestJS app runs inside Cloudflare Pages through the Node HTTP support of Workers, and on plain Node in Docker. Only four pieces change: the database driver, how the assistant is called, the cookie flag and the entry file. SQL is written once, for D1 and SQLite.

**Cost.** No Postgres and no ORM. The app uses a database interface of two calls and handwritten SQL. NestJS also makes the server file larger (530 KB compressed) than a small router would. It stays because modules, guards and pipes keep rules and permissions easy to find.
