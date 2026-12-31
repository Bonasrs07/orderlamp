import { randomUUID } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Db, type Statement } from './db';
import type { Session } from './session';

export type StockStatus = 'ok' | 'low' | 'out';
export interface StockItem { id: string; name: string; unit: 'g' | 'ml' | 'un'; minimum: number; unit_cost_cents: number; balance: number; status: StockStatus }

const statusOf = (balance: number, minimum: number): StockStatus => (balance <= 0 ? 'out' : balance <= minimum ? 'low' : 'ok');

/** The balance is never written: it is the sum of the moves. So every change keeps who, when and why. */
@Injectable()
export class StockService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async list({ workspace }: Session): Promise<StockItem[]> {
    const rows = await this.db.all<Omit<StockItem, 'status'>>(
      'select id, name, unit, minimum, unit_cost_cents, balance from stock_balance where workspace_id = ? order by name', workspace);
    return rows.map((row) => ({ ...row, status: statusOf(row.balance, row.minimum) }));
  }

  async find(session: Session, id: string) {
    const item = (await this.list(session)).find((i) => i.id === id);
    if (!item) throw new NotFoundException('Stock item not found.');
    const [moves, products] = await Promise.all([
      this.db.all(
        `select m.id, m.kind, m.quantity, m.note, m.created_at, o.table_number
         from stock_moves m left join orders o on o.id = m.order_id
         where m.workspace_id = ? and m.stock_item_id = ? order by m.created_at desc, m.rowid desc limit 30`, session.workspace, id),
      this.db.all(
        `select p.name, r.quantity from recipes r join products p on p.id = r.product_id and p.workspace_id = ?
         where r.stock_item_id = ? order by p.name`, session.workspace, id),
    ]);
    return { ...item, moves, products };
  }

  /** A purchase adds to the balance. With the price paid, it also updates the cost, and with it the margin of every dish. */
  async purchase(session: Session, id: string, quantity: number, paidCents?: number) {
    const statements: Statement[] = [[
      `insert into stock_moves (id, workspace_id, stock_item_id, kind, quantity, note, created_at)
       select ?, workspace_id, id, 'purchase', ?, '', ? from stock_items where workspace_id = ? and id = ?`,
      randomUUID(), quantity, new Date().toISOString(), session.workspace, id,
    ]];
    if (paidCents !== undefined) statements.push([
      `update stock_items set unit_cost_cents = cast(round(? * case unit when 'un' then 1.0 else 1000.0 end / ?) as integer) where workspace_id = ? and id = ?`,
      paidCents, quantity, session.workspace, id,
    ]);
    const [added] = await this.db.batch(statements);
    if (!added) throw new NotFoundException('Stock item not found.');
    return this.find(session, id);
  }

  /** The person types what is on the shelf. The difference is worked out inside the write, so a sale at that moment is not lost. */
  async count(session: Session, id: string, counted: number, reason: string) {
    const added = await this.db.run(
      `insert into stock_moves (id, workspace_id, stock_item_id, kind, quantity, note, created_at)
       select ?, workspace_id, id, 'count', ? - balance, ?, ? from stock_balance where workspace_id = ? and id = ?`,
      randomUUID(), counted, reason, new Date().toISOString(), session.workspace, id);
    if (!added) throw new NotFoundException('Stock item not found.');
    return this.find(session, id);
  }
}
