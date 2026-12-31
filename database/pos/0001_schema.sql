-- Money is always integer cents. Times are ISO strings in UTC.
-- Runs unchanged on Cloudflare D1 and on SQLite in Docker.

-- Each visitor of the demo gets a private workspace, so nobody sees what somebody else typed.
create table workspaces (
  id          text primary key,
  created_at  text not null
) strict;

create table dining_tables (
  number  integer primary key check (number > 0),
  seats   integer not null check (seats > 0)
) strict;

create table categories (
  id          text primary key,
  name        text not null unique,
  sort_order  integer not null
) strict;

-- Each copy has its own menu. The workspace called "template" is the one every new copy starts from.
create table products (
  workspace_id   text not null references workspaces (id) on delete cascade,
  id             text not null,
  category_id    text not null references categories (id),
  name           text not null check (length(trim(name)) > 0),
  description    text not null default '',
  allergens      text not null default '[]' check (json_valid(allergens)),
  price_cents    integer not null check (price_cents >= 0),
  needs_kitchen  integer not null check (needs_kitchen in (0, 1)),
  available      integer not null default 1 check (available in (0, 1)),
  sort_order     integer not null,
  primary key (workspace_id, id),
  unique (workspace_id, name)
) strict;

create table stock_items (
  workspace_id     text not null references workspaces (id) on delete cascade,
  id               text not null,
  name             text not null,
  -- Quantities are whole numbers of the small unit, so nothing is lost to rounding: 1500 g, 750 ml, 12 un.
  unit             text not null check (unit in ('g', 'ml', 'un')),
  minimum          integer not null check (minimum >= 0),
  -- Price of 1 kg, 1 litre or 1 unit, from the last purchase.
  unit_cost_cents  integer not null check (unit_cost_cents >= 0),
  primary key (workspace_id, id)
) strict;

-- What one portion takes from the stock. The same for every copy.
create table recipes (
  product_id     text not null,
  stock_item_id  text not null,
  quantity       integer not null check (quantity > 0),
  primary key (product_id, stock_item_id)
) strict;

-- Sales of the weeks before the visit. Made up, read-only and shared by every copy.
-- There are 35 slots, five weeks. Slot 35 is the part of today that happened before the visitor arrived.
create table past_days (
  slot          integer primary key check (slot between 0 and 35),
  orders        integer not null,
  items_cents   integer not null,
  service_cents integer not null
) strict;
create table past_products (
  slot          integer not null,
  product_id    text not null,
  quantity      integer not null,
  amount_cents  integer not null,
  primary key (slot, product_id)
) strict;
create table past_payments (
  slot          integer not null,
  method        text not null,
  amount_cents  integer not null,
  primary key (slot, method)
) strict;

create table cash_sessions (
  id                   text primary key,
  workspace_id         text not null references workspaces (id) on delete cascade,
  opened_at            text not null,
  opening_float_cents  integer not null check (opening_float_cents >= 0),
  closed_at            text,
  expected_cents       integer,
  counted_cents        integer check (counted_cents >= 0),
  -- Closing is all or nothing.
  check ((closed_at is null) = (expected_cents is null) and (closed_at is null) = (counted_cents is null)),
  unique (workspace_id, id)
) strict;
create unique index one_open_cash_session on cash_sessions (workspace_id) where closed_at is null;

create table orders (
  id               text primary key,
  workspace_id     text not null references workspaces (id) on delete cascade,
  table_number     integer not null references dining_tables (number),
  cash_session_id  text not null,
  opened_at        text not null,
  status           text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  finished_at      text,
  service_percent  integer not null default 10 check (service_percent in (0, 10)),
  check ((status = 'open') = (finished_at is null)),
  unique (workspace_id, id),
  foreign key (workspace_id, cash_session_id) references cash_sessions (workspace_id, id) on delete cascade
) strict;
-- Two waiters open the same table at the same moment: the database refuses the second one.
create unique index one_open_order_per_table on orders (workspace_id, table_number) where status = 'open';

create table order_items (
  id                text primary key,
  workspace_id      text not null,
  order_id          text not null,
  product_id        text not null,
  -- Copied when the item is ordered: a later price change never rewrites a bill.
  product_name      text not null,
  unit_price_cents  integer not null check (unit_price_cents >= 0),
  quantity          integer not null check (quantity between 1 and 99),
  note              text not null default '' check (length(note) <= 200),
  needs_kitchen     integer not null check (needs_kitchen in (0, 1)),
  status            text not null check (status in ('queued', 'preparing', 'ready', 'served', 'cancelled')),
  sent_at           text not null,
  started_at        text,
  ready_at          text,
  cancel_reason     text,
  cancelled_by      text,
  cancelled_at      text,
  check ((status = 'cancelled') = (cancel_reason is not null)),
  check (cancel_reason is null or length(trim(cancel_reason)) > 0),
  foreign key (workspace_id, order_id) references orders (workspace_id, id) on delete cascade,
  foreign key (workspace_id, product_id) references products (workspace_id, id) on delete cascade
) strict;
create index items_of_order on order_items (order_id);
create index kitchen_queue on order_items (workspace_id, sent_at) where status in ('queued', 'preparing', 'ready');

create table payments (
  id               text primary key,
  workspace_id     text not null,
  order_id         text not null,
  cash_session_id  text not null,
  method           text not null check (method in ('cash', 'card', 'pix')),
  amount_cents     integer not null check (amount_cents > 0),
  -- Created by the screen. A double tap or a retry cannot charge twice.
  request_id       text not null,
  created_at       text not null,
  unique (workspace_id, request_id),
  foreign key (workspace_id, order_id) references orders (workspace_id, id) on delete cascade,
  foreign key (workspace_id, cash_session_id) references cash_sessions (workspace_id, id) on delete cascade
) strict;
create index payments_of_order on payments (order_id);
create index payments_of_session on payments (cash_session_id);

-- The stock is a ledger: every change is a line, and the balance is their sum. Nothing overwrites a balance.
create table stock_moves (
  id             text primary key,
  workspace_id   text not null,
  stock_item_id  text not null,
  kind           text not null check (kind in ('opening', 'purchase', 'count', 'sale')),
  quantity       integer not null,
  order_id       text,
  note           text not null default '',
  created_at     text not null,
  check ((kind = 'sale') = (order_id is not null)),
  foreign key (workspace_id, stock_item_id) references stock_items (workspace_id, id) on delete cascade
) strict;
create index moves_of_item on stock_moves (workspace_id, stock_item_id);
-- One order takes each ingredient once, however many times the closing runs.
create unique index one_sale_move on stock_moves (order_id, stock_item_id) where kind = 'sale';

create view stock_balance as
select s.workspace_id, s.id, s.name, s.unit, s.minimum, s.unit_cost_cents,
  (select coalesce(sum(m.quantity), 0) from stock_moves m where m.workspace_id = s.workspace_id and m.stock_item_id = s.id) as balance
from stock_items s;

-- What one portion costs with the last purchase prices. Null when the product has no recipe.
create view product_cost as
select p.workspace_id, p.id as product_id,
  (select cast(round(sum(r.quantity * s.unit_cost_cents * 1.0 / case s.unit when 'un' then 1 else 1000 end)) as integer)
   from recipes r join stock_items s on s.workspace_id = p.workspace_id and s.id = r.stock_item_id
   where r.product_id = p.id) as cost_cents
from products p;

-- The only place that adds up a bill.
create view order_totals as
select t.*, t.items_cents + t.service_cents as total_cents,
       t.items_cents + t.service_cents - t.paid_cents as due_cents
from (
  select b.*, (b.items_cents * b.service_percent + 50) / 100 as service_cents
  from (
    select o.id as order_id, o.workspace_id, o.service_percent,
      (select coalesce(sum(i.unit_price_cents * i.quantity), 0) from order_items i
        where i.order_id = o.id and i.status <> 'cancelled') as items_cents,
      (select coalesce(sum(p.amount_cents), 0) from payments p where p.order_id = o.id) as paid_cents,
      (select count(*) from payments p where p.order_id = o.id) as payment_count
    from orders o
  ) b
) t;
