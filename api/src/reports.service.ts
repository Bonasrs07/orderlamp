import { Inject, Injectable } from '@nestjs/common';
import { Db } from './db';
import type { Session } from './session';
import { StockService } from './stock.service';

export const PERIODS = [1, 7, 30] as const;
export type Period = (typeof PERIODS)[number];
export interface Day { date: string; orders: number; total_cents: number }
export interface ProductSales { product_id: string; name: string; quantity: number; amount_cents: number; cost_cents: number | null }
export interface Cancellation { product_name: string; quantity: number; amount_cents: number; cancel_reason: string; cancelled_by: string; cancelled_at: string; table_number: number }
export interface Closing { closed_at: string; expected_cents: number; counted_cents: number; difference_cents: number }
export interface Attention { kind: 'stock' | 'kitchen' | 'table' | 'margin' | 'cash'; text: string; link: string }

/** A dish should not cost more than this share of its price. */
export const COST_LIMIT = 0.35;
const SLOTS = 35;
const TODAY = 35;
const DAY_MS = 86_400_000;

/**
 * Which made-up day stands for a real date. Five weeks repeat, and slot 0 is a Monday, so weekends stay busy.
 * Day zero of Unix time was a Thursday, which is slot 3.
 */
export const slotOf = (date: string) => (Math.floor(Date.parse(date) / DAY_MS) + 3) % SLOTS;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/**
 * Two sources meet here: the made-up weeks before the visit, and what the visitor sells now.
 * A copy lives for two days at most, so everything the visitor sells counts as today.
 */
@Injectable()
export class ReportsService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(StockService) private readonly stock: StockService) {}

  async sales({ workspace }: Session, period: Period) {
    const last = Date.parse(today());
    const dates = Array.from({ length: period }, (_, i) => new Date(last - (period - 1 - i) * DAY_MS).toISOString().slice(0, 10));
    const slots = dates.map((date, i) => (i === period - 1 ? TODAY : slotOf(date)));
    const slotList = JSON.stringify(slots);
    const past = 'slot in (select value from json_each(?))';

    const [pastDays, now, payments, products, cancellations, closings] = await Promise.all([
      this.db.all<{ slot: number; orders: number; total_cents: number }>(`select slot, orders, items_cents + service_cents as total_cents from past_days where ${past}`, slotList),
      this.db.get<{ orders: number; total_cents: number }>(
        `select count(*) as orders, coalesce(sum(v.total_cents), 0) as total_cents from orders o join order_totals v on v.order_id = o.id where o.workspace_id = ? and o.status = 'closed'`, workspace),
      this.db.all<{ method: string; amount_cents: number }>(
        `select method, sum(amount_cents) as amount_cents from (
           select method, amount_cents from past_payments where ${past}
           union all select p.method, p.amount_cents from payments p join orders o on o.id = p.order_id where o.workspace_id = ? and o.status = 'closed'
         ) group by method order by 2 desc`, slotList, workspace),
      this.db.all<ProductSales>(
        `select s.product_id, p.name, sum(s.quantity) as quantity, sum(s.amount_cents) as amount_cents, sum(s.quantity) * k.cost_cents as cost_cents from (
           select product_id, quantity, amount_cents from past_products where ${past}
           union all select i.product_id, i.quantity, i.quantity * i.unit_price_cents from order_items i join orders o on o.id = i.order_id
             where o.workspace_id = ? and o.status = 'closed' and i.status <> 'cancelled'
         ) s join products p on p.workspace_id = ? and p.id = s.product_id
         join product_cost k on k.workspace_id = p.workspace_id and k.product_id = p.id
         group by s.product_id order by 4 desc`, slotList, workspace, workspace),
      this.db.all<Cancellation>(
        `select i.product_name, i.quantity, i.quantity * i.unit_price_cents as amount_cents, i.cancel_reason, i.cancelled_by, i.cancelled_at, o.table_number
         from order_items i join orders o on o.id = i.order_id where i.workspace_id = ? and i.status = 'cancelled' order by i.cancelled_at desc limit 50`, workspace),
      this.db.all<Closing>(
        `select closed_at, expected_cents, counted_cents, counted_cents - expected_cents as difference_cents
         from cash_sessions where workspace_id = ? and closed_at is not null order by closed_at desc limit 20`, workspace),
    ]);

    const days: Day[] = dates.map((date, i) => {
      const before = pastDays.find((d) => d.slot === slots[i]);
      const mineToday = i === period - 1 ? now! : { orders: 0, total_cents: 0 };
      return { date, orders: (before?.orders ?? 0) + mineToday.orders, total_cents: (before?.total_cents ?? 0) + mineToday.total_cents };
    });
    const total = days.reduce((sum, d) => sum + d.total_cents, 0);
    const orders = days.reduce((sum, d) => sum + d.orders, 0);
    return { period, total_cents: total, orders, average_cents: orders ? Math.round(total / orders) : 0, days, payments, products, cancellations, closings };
  }

  /** What the manager opens first: today's numbers and what needs a hand, each with the place to solve it. */
  async overview(session: Session) {
    const [todaySales, week, open, attention] = await Promise.all([
      this.sales(session, 1), this.sales(session, 7),
      this.db.get<{ tables: number; total_cents: number }>(
        `select count(*) as tables, coalesce(sum(v.total_cents), 0) as total_cents from orders o join order_totals v on v.order_id = o.id where o.workspace_id = ? and o.status = 'open'`, session.workspace),
      this.attention(session),
    ]);
    return {
      today: { total_cents: todaySales.total_cents, orders: todaySales.orders, average_cents: todaySales.average_cents },
      open: open!, days: week.days, top: week.products.slice(0, 5), attention,
    };
  }

  /** Fixed rules, not AI: the same facts always raise the same warnings. */
  async attention(session: Session): Promise<Attention[]> {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    const [stock, waiting, slow, costly, cash] = await Promise.all([
      this.stock.list(session),
      this.db.all<{ table_number: number; order_id: string; n: number }>(
        `select o.table_number, o.id as order_id, count(*) as n from order_items i join orders o on o.id = i.order_id
         where i.workspace_id = ? and o.status = 'open' and i.status = 'ready' and i.ready_at < ? group by o.id order by min(i.ready_at)`, session.workspace, ago(5)),
      this.db.all<{ table_number: number; id: string }>(`select table_number, id from orders where workspace_id = ? and status = 'open' and opened_at < ? order by opened_at`, session.workspace, ago(60)),
      this.db.all<{ name: string; share: number }>(
        `select p.name, k.cost_cents * 1.0 / p.price_cents as share from products p join product_cost k on k.workspace_id = p.workspace_id and k.product_id = p.id
         where p.workspace_id = ? and p.price_cents > 0 and k.cost_cents > p.price_cents * ${COST_LIMIT} order by share desc`, session.workspace),
      this.db.get('select 1 from cash_sessions where workspace_id = ? and closed_at is null', session.workspace),
    ]);
    const names = (status: string) => stock.filter((s) => s.status === status).map((s) => s.name);
    const [out, low] = [names('out'), names('low')];
    return [
      ...(cash ? [] : [{ kind: 'cash', text: 'The cash drawer is closed, so no table can open.', link: 'cash' } as const]),
      ...waiting.map((w) => ({ kind: 'kitchen', text: `Table ${w.table_number} has ${w.n} ${w.n === 1 ? 'item' : 'items'} ready for more than 5 minutes.`, link: `order/${w.order_id}` }) as const),
      ...(out.length ? [{ kind: 'stock', text: `Out of stock: ${out.join(', ')}.`, link: 'stock' } as const] : []),
      ...(low.length ? [{ kind: 'stock', text: `Running low: ${low.join(', ')}.`, link: 'stock' } as const] : []),
      ...slow.map((o) => ({ kind: 'table', text: `Table ${o.table_number} is open for more than an hour.`, link: `order/${o.id}` }) as const),
      ...costly.map((c) => ({ kind: 'margin', text: `${c.name}: ingredients take ${Math.round(c.share * 100)}% of the price.`, link: 'menu' }) as const),
    ];
  }
}
