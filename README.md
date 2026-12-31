# Orderlamp

**Demo of a point of sale for restaurants, with a fictional restaurant and fictional data.** Waiters open tables and send orders, the kitchen puts dishes under the lamp, and the cashier splits bills and counts the drawer. The manager follows sales, menu, stock and costs, and asks an assistant about any of it.

**[Open the live demo](https://orderlamp.pages.dev)**

![Today screen: sales of the day, what needs a hand, best sellers and the last seven days](docs/images/today.png)

## What it shows

- **Rules that hold when two people tap at once.** Opening a table, moving a dish and taking a payment are single statements that check and change together. The same payment request arriving twice charges once.
- **Stock that explains itself.** Nothing overwrites a quantity. Sales, purchases and counts are lines in a ledger, and the balance is their sum.
- **An assistant that does not do the math.** Plain code writes the sales, product and stock reports, and the model only reads them. It cites the source, says "I could not find this" otherwise, and [56 questions grade it](evals/README.md).
- **Numbers only for who may see them.** The reports reach the model only when the manager asks. A waiter cannot talk it into telling, because it never had them.
- **One codebase, two places to run.** The same NestJS API runs on Cloudflare Workers with D1, and in Docker with SQLite.
- **Two services.** The assistant is separate, so when it is down the restaurant keeps selling.

| Service | Back office |
| --- | --- |
| ![Floor screen with an amber table that has food ready](docs/images/floor.png) | ![Stock screen with what is out and what is low](docs/images/stock.png) |

## Stack

TypeScript, NestJS, React, Cloudflare Pages, Workers, D1 and Workers AI, Docker, Vitest, GitHub Actions.

This demo runs on Cloudflare. For production apps I use Supabase and Vercel.

```mermaid
flowchart LR
  B[Browser, React] --> P[Pages: screens and the NestJS API]
  P --> D[(D1 or SQLite)]
  P -->|question, menu, reports| S[Assistant service]
  P -->|one more change| H[Housekeeping: limit and daily clean-up]
  H --> D
  S --> M[Workers AI: search and answer]
  S --> U[(D1: answers per day)]
```

Only Pages has a public address. The assistant and the housekeeping are private Workers, reached through service bindings. Docker runs the API and the assistant, and needs no housekeeping.

## Run it

With Docker and no account anywhere:

```
docker compose up --build
```

Open http://localhost:3000 and pick a role. Without an AI model, the assistant shows the closest section of the manual, menu or reports instead of writing an answer.

With Node 22 and the Cloudflare simulator:

```
npm ci
cp api/.dev.vars.example api/.dev.vars
npm run dev
```

## Check it

```
npm run check
npm test
npm run eval -- http://localhost:3000
```

The 35 tests go through HTTP, so the same file also checks a running copy: `TEST_URL=http://localhost:8787 npm test`. They pass on SQLite and on the Cloudflare simulator with D1.

## What is simulated, and what was left out

No card or Pix is charged, nothing is printed, and the sales before today were made up. Tax invoices, delivery, card machines, real sign-in and more than one restaurant are not here. This is a small version made to be read. The reasons behind the main choices are in [docs/decisions](docs/decisions), the business rules in [docs/RULES.md](docs/RULES.md) and the security notes in [docs/SECURITY.md](docs/SECURITY.md).

Built by me with AI coding agents.
