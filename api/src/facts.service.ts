import { Inject, Injectable } from '@nestjs/common';
import type { Source } from '../../assistant/src/answer';
import { ReportsService } from './reports.service';
import type { Session } from './session';
import { StockService } from './stock.service';

const money = (cents: number) => `R$ ${(cents / 100).toFixed(2)}`;
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

/**
 * The numbers the assistant may talk about, written out by plain code. Sums, orders and comparisons happen here,
 * because a language model repeats a number well and calculates it badly.
 */
@Injectable()
export class FactsService {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService, @Inject(StockService) private readonly stock: StockService) {}

  /** Only the manager gets them. For any other role the numbers never leave the API, so no question can bring them out. */
  async for(session: Session): Promise<Source[]> {
    if (session.role !== 'manager') return [];
    const [day, week, month, stock] = await Promise.all([
      this.reports.sales(session, 1), this.reports.sales(session, 7), this.reports.sales(session, 30), this.stock.list(session),
    ]);
    const summary = (label: string, r: typeof day) => `${label}: ${money(r.total_cents)} in ${r.orders} orders, ${money(r.average_cents)} per order on average.`;
    const best = [...week.days].sort((a, b) => b.total_cents - a.total_cents)[0]!;
    const withCost = week.products.filter((p) => p.cost_cents !== null).map((p) => ({ ...p, margin: 1 - p.cost_cents! / p.amount_cents }))
      .sort((a, b) => b.margin - a.margin);
    const amount = (n: number, unit: string) => (unit === 'un' ? `${n} units` : `${n} ${unit}`);
    const items = (status: string) => stock.filter((s) => s.status === status).map((s) => `${s.name} (${s.balance < 0 ? `${amount(-s.balance, s.unit)} below zero, needs a count` : `${amount(s.balance, s.unit)} left`}, minimum ${amount(s.minimum, s.unit)})`);
    return [
      {
        title: 'Sales report',
        text: [
          summary('How much we sell. Today', day), summary('Last 7 days, today included', week), summary('Last 30 days, today included', month),
          `The best day of the week, counting the last 7: ${weekday.format(new Date(best.date))}, ${money(best.total_cents)}.`,
          `Day by day: ${week.days.map((d) => `${weekday.format(new Date(d.date))} ${money(d.total_cents)}`).join('; ')}.`,
          `How guests paid in the last 7 days: ${week.payments.map((p) => `${p.method} ${money(p.amount_cents)}`).join(', ')}.`,
        ].join('\n'),
      },
      {
        title: 'Products report',
        text: [
          `Which dishes and drinks sell the most, last 7 days, from the most money to the least: ${week.products.map((p) => `${p.name}, ${p.quantity} sold, ${money(p.amount_cents)}`).join('; ')}.`,
          `What each dish leaves after ingredients, as a share of the price, from the best to the worst: ${withCost.map((p) => `${p.name} ${Math.round(p.margin * 100)}%`).join(', ')}.`,
        ].join('\n'),
      },
      {
        title: 'Stock report',
        text: [
          `What we need to buy first, out of stock: ${items('out').join('; ') || 'nothing'}.`, `What we need to buy soon, running low: ${items('low').join('; ') || 'nothing'}.`,
          `Enough: ${items('ok').join('; ')}.`,
        ].join('\n'),
      },
    ];
  }
}
