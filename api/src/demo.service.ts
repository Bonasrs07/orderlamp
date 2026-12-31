import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Db, type Statement } from './db';

type SeedItem = [product: string, quantity: number, status: 'queued' | 'preparing' | 'ready' | 'served', note?: string];
/** What a new visitor finds: a dinner service already running, so every screen has something to show. */
const SERVICE: { table: number; minutesAgo: number; items: SeedItem[] }[] = [
  { table: 2, minutesAgo: 24, items: [['draft-lager-300-ml', 2, 'served'], ['lantern-burger', 1, 'ready'], ['tomato-and-lime-salad', 1, 'ready']] },
  { table: 6, minutesAgo: 9, items: [['pumpkin-croquettes', 1, 'preparing'], ['short-rib-stew', 2, 'preparing'], ['mushroom-rice', 1, 'queued', 'No leeks']] },
  { table: 9, minutesAgo: 71, items: [['grilled-river-fish', 3, 'served'], ['kids-pasta', 1, 'served'], ['lime-tart', 2, 'served'], ['lime-soda', 4, 'served']] },
];
const FLOAT_CENTS = 20_000;
const READY_MINUTES_AGO = 7;
/** The menu and the stock that every new copy starts from. */
const TEMPLATE = 'template';

/** Each visitor works in a private copy of the restaurant, removed after two days. */
@Injectable()
export class DemoService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async exists(workspace: string) {
    return Boolean(await this.db.get('select 1 from workspaces where id = ?', workspace));
  }

  async prepare(workspace: string) {
    const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
    const created = await this.db.run('insert or ignore into workspaces values (?, ?)', workspace, at(0));
    if (!created) return;
    const drawer = randomUUID();
    const statements: Statement[] = [
      [`insert into products select ?, id, category_id, name, description, allergens, price_cents, needs_kitchen, available, sort_order from products where workspace_id = '${TEMPLATE}'`, workspace],
      [`insert into stock_items select ?, id, name, unit, minimum, unit_cost_cents from stock_items where workspace_id = '${TEMPLATE}'`, workspace],
      [`insert into stock_moves select ? || '-' || stock_item_id, ?, stock_item_id, kind, quantity, null, note, ? from stock_moves where workspace_id = '${TEMPLATE}'`, workspace, workspace, at(95)],
      ['insert into cash_sessions (id, workspace_id, opened_at, opening_float_cents) values (?, ?, ?, ?)', drawer, workspace, at(95), FLOAT_CENTS],
    ];
    for (const { table, minutesAgo, items } of SERVICE) {
      const order = randomUUID();
      statements.push(['insert into orders (id, workspace_id, table_number, cash_session_id, opened_at) values (?, ?, ?, ?, ?)', order, workspace, table, drawer, at(minutesAgo)]);
      for (const [product, quantity, status, note = ''] of items) {
        const sentAt = at(minutesAgo - 1);
        statements.push([
          `insert into order_items (id, workspace_id, order_id, product_id, product_name, unit_price_cents, quantity, note, needs_kitchen, status, sent_at, started_at, ready_at)
           select ?, ?, ?, id, name, price_cents, ?, ?, needs_kitchen, ?, ?, ?, ? from products where workspace_id = ? and id = ?`,
          randomUUID(), workspace, order, quantity, note, status, sentAt,
          status === 'queued' ? null : sentAt, status === 'ready' || status === 'served' ? at(READY_MINUTES_AGO) : null, workspace, product,
        ]);
      }
    }
    await this.db.batch(statements);
  }
}
