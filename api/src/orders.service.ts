import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Db, isDuplicate, type Statement } from './db';
import type { Session } from './session';

export const MAX_PAYMENTS = 6;

export interface Totals {
  items_cents: number; service_percent: number; service_cents: number; total_cents: number;
  paid_cents: number; due_cents: number; payment_count: number;
}
interface OrderRow { id: string; table_number: number; status: 'open' | 'closed' | 'cancelled'; opened_at: string }
interface NewItem { productId: string; quantity: number; note: string }
interface Payment { method: 'cash' | 'card' | 'pix'; amountCents: number; requestId: string }

const now = () => new Date().toISOString();

/**
 * Every rule that two people could break at the same time lives inside the write itself:
 * one statement checks and changes. Reading first and writing later would leave a gap between the two.
 */
@Injectable()
export class OrdersService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async floor({ workspace }: Session) {
    const [tables, cash] = await Promise.all([
      this.db.all<{ number: number; seats: number; order_id: string | null; opened_at: string | null; total_cents: number | null; ready: number }>(
        `select t.number, t.seats, o.id as order_id, o.opened_at, v.total_cents,
                (select count(*) from order_items i where i.order_id = o.id and i.status = 'ready') as ready
         from dining_tables t
         left join orders o on o.table_number = t.number and o.workspace_id = ? and o.status = 'open'
         left join order_totals v on v.order_id = o.id
         order by t.number`, workspace),
      this.db.get('select id from cash_sessions where workspace_id = ? and closed_at is null', workspace),
    ]);
    return { cashOpen: Boolean(cash), tables };
  }

  async find({ workspace }: Session, id: string) {
    const order = await this.db.get<OrderRow>('select id, table_number, status, opened_at from orders where workspace_id = ? and id = ?', workspace, id);
    if (!order) throw new NotFoundException('Order not found.');
    const [items, payments, totals] = await Promise.all([
      this.db.all(`select id, product_name, unit_price_cents, quantity, note, status, cancel_reason from order_items where order_id = ? order by sent_at, rowid`, id),
      this.db.all('select id, method, amount_cents, created_at from payments where order_id = ? order by created_at, rowid', id),
      this.db.get<Totals>('select * from order_totals where order_id = ?', id),
    ]);
    return { ...order, items, payments, totals: totals! };
  }

  async open(session: Session, table: number) {
    const id = randomUUID();
    try {
      const opened = await this.db.run(
        `insert into orders (id, workspace_id, table_number, cash_session_id, opened_at)
         select ?, c.workspace_id, t.number, c.id, ?
         from cash_sessions c join dining_tables t on t.number = ?
         where c.workspace_id = ? and c.closed_at is null`, id, now(), table, session.workspace);
      if (!opened) throw new ConflictException('Open the cash drawer before opening a table.');
    } catch (error) {
      if (isDuplicate(error, 'orders')) throw new ConflictException('This table is already open.');
      throw error;
    }
    return this.find(session, id);
  }

  async addItems(session: Session, orderId: string, items: NewItem[]) {
    const sentAt = now();
    const inserts = items.map((item): Statement => [
      `insert into order_items (id, workspace_id, order_id, product_id, product_name, unit_price_cents, quantity, note, needs_kitchen, status, sent_at, ready_at)
       select ?, o.workspace_id, o.id, p.id, p.name, p.price_cents, ?, ?, p.needs_kitchen,
              case p.needs_kitchen when 1 then 'queued' else 'ready' end, ?, case p.needs_kitchen when 1 then null else ? end
       from orders o join products p on p.workspace_id = o.workspace_id and p.id = ? and p.available = 1
       where o.workspace_id = ? and o.id = ? and o.status = 'open'`,
      randomUUID(), item.quantity, item.note, sentAt, sentAt, item.productId, session.workspace, orderId,
    ]);
    const known = await this.db.all<{ id: string }>(
      `select id from products where workspace_id = ? and available = 1 and id in (select value from json_each(?))`,
      session.workspace, JSON.stringify(items.map((i) => i.productId)));
    if (known.length !== new Set(items.map((i) => i.productId)).size) throw new BadRequestException('One of the products is off the menu right now.');
    const changes = await this.db.batch(inserts);
    if (changes.some((n) => n === 0)) await this.explain(session, orderId, 'This order is no longer open.');
    return this.find(session, orderId);
  }

  async cancelItem(session: Session, orderId: string, itemId: string, reason: string) {
    // Once the kitchen has started, only the manager cancels.
    const statuses = session.role === 'manager' ? `'queued', 'preparing', 'ready', 'served'` : `'queued'`;
    const changed = await this.db.run(
      `update order_items set status = 'cancelled', cancel_reason = ?, cancelled_by = ?, cancelled_at = ?
       where workspace_id = ? and order_id = ? and id = ? and (status in (${statuses}) or (needs_kitchen = 0 and status = 'ready'))
         and exists (select 1 from order_totals v join orders o on o.id = v.order_id
                     where o.id = order_items.order_id and o.status = 'open' and v.payment_count = 0)`,
      reason, session.role, now(), session.workspace, orderId, itemId);
    if (!changed) {
      await this.explain(session, orderId, session.role === 'manager'
        ? 'This item is already cancelled.'
        : 'The kitchen has started this item. Ask the manager to cancel it.', { lockedByPayment: true });
    }
    return this.find(session, orderId);
  }

  async serveItem(session: Session, orderId: string, itemId: string) {
    const changed = await this.db.run(
      `update order_items set status = 'served' where workspace_id = ? and order_id = ? and id = ? and status = 'ready'`,
      session.workspace, orderId, itemId);
    if (!changed) throw new ConflictException('This item is not ready yet.');
    return this.find(session, orderId);
  }

  async setService(session: Session, orderId: string, percent: 0 | 10) {
    const changed = await this.db.run(
      `update orders set service_percent = ? where workspace_id = ? and id = ? and status = 'open'
         and not exists (select 1 from payments p where p.order_id = orders.id)`, percent, session.workspace, orderId);
    if (!changed) await this.explain(session, orderId, 'The service charge cannot change now.', { lockedByPayment: true });
    return this.find(session, orderId);
  }

  /**
   * Takes a payment. In the same transaction, when nothing is left to pay, closes the order and takes the ingredients from the stock.
   * Selling never stops because of the stock: a balance below zero is a sign that somebody has to count it.
   */
  async pay(session: Session, orderId: string, payment: Payment) {
    try {
      const [paid] = await this.db.batch([
        [`insert into payments (id, workspace_id, order_id, cash_session_id, method, amount_cents, request_id, created_at)
          select ?, o.workspace_id, o.id, o.cash_session_id, ?, ?, ?, ?
          from orders o join order_totals v on v.order_id = o.id
          where o.workspace_id = ? and o.id = ? and o.status = 'open' and ? <= v.due_cents
            and (v.payment_count < ${MAX_PAYMENTS - 1} or (v.payment_count = ${MAX_PAYMENTS - 1} and ? = v.due_cents))`,
        randomUUID(), payment.method, payment.amountCents, payment.requestId, now(), session.workspace, orderId, payment.amountCents, payment.amountCents],
        [`update orders set status = 'closed', finished_at = ?
          where workspace_id = ? and id = ? and status = 'open'
            and exists (select 1 from order_totals v where v.order_id = orders.id and v.due_cents = 0 and v.payment_count > 0)`,
        now(), session.workspace, orderId],
        [`insert or ignore into stock_moves (id, workspace_id, stock_item_id, kind, quantity, order_id, created_at)
          select lower(hex(randomblob(16))), i.workspace_id, r.stock_item_id, 'sale', -sum(r.quantity * i.quantity), i.order_id, ?
          from order_items i join orders o on o.id = i.order_id join recipes r on r.product_id = i.product_id
          where i.workspace_id = ? and i.order_id = ? and i.status <> 'cancelled' and o.status = 'closed'
          group by r.stock_item_id`,
        now(), session.workspace, orderId],
      ]);
      if (!paid) {
        const { totals } = await this.explainOpen(session, orderId);
        if (payment.amountCents > totals.due_cents) throw new ConflictException('The payment is larger than what is left to pay.');
        throw new ConflictException(`A bill splits into up to ${MAX_PAYMENTS} payments, and the last one has to settle it.`);
      }
    } catch (error) {
      // The same request arriving again is a success, not a second charge.
      if (!isDuplicate(error, 'payments')) throw error;
      const same = await this.db.get('select 1 from payments where workspace_id = ? and request_id = ? and order_id = ? and amount_cents = ?',
        session.workspace, payment.requestId, orderId, payment.amountCents);
      if (!same) throw new ConflictException('This payment request was already used.');
    }
    return this.find(session, orderId);
  }

  /** Frees a table that was opened by mistake. */
  async discard(session: Session, orderId: string) {
    const changed = await this.db.run(
      `update orders set status = 'cancelled', finished_at = ? where workspace_id = ? and id = ? and status = 'open'
         and not exists (select 1 from order_items i where i.order_id = orders.id and i.status <> 'cancelled')
         and not exists (select 1 from payments p where p.order_id = orders.id)`, now(), session.workspace, orderId);
    if (!changed) await this.explain(session, orderId, 'Only an empty order can be discarded.');
    return this.find(session, orderId);
  }

  /** A guest may pay before the food is done, so a closed order still shows what is left to cook. */
  kitchen({ workspace }: Session) {
    return this.db.all(
      `select i.id, i.product_name, i.quantity, i.note, i.status, i.sent_at, i.ready_at, o.table_number
       from order_items i join orders o on o.id = i.order_id
       where i.workspace_id = ? and i.needs_kitchen = 1
         and (i.status in ('queued', 'preparing') or (i.status = 'ready' and o.status = 'open'))
       order by i.sent_at, i.rowid`, workspace);
  }

  async advance(session: Session, itemId: string, from: 'queued' | 'preparing') {
    const [to, column] = from === 'queued' ? ['preparing', 'started_at'] : ['ready', 'ready_at'];
    const changed = await this.db.run(
      `update order_items set status = ?, ${column} = ? where workspace_id = ? and id = ? and status = ? and needs_kitchen = 1`,
      to!, now(), session.workspace, itemId, from);
    if (!changed) throw new ConflictException('Someone already moved this item, or it was cancelled.');
    return this.kitchen(session);
  }

  private async explainOpen(session: Session, orderId: string) {
    const order = await this.find(session, orderId);
    if (order.status !== 'open') throw new ConflictException('This order is no longer open.');
    return order;
  }

  /** The write was refused: find out why, so the screen can say it in plain words. */
  private async explain(session: Session, orderId: string, otherwise: string, { lockedByPayment = false } = {}): Promise<never> {
    const { totals } = await this.explainOpen(session, orderId);
    if (lockedByPayment && totals.payment_count > 0) throw new ConflictException('A payment is already in, so the bill can no longer go down.');
    throw new ConflictException(otherwise);
  }
}


