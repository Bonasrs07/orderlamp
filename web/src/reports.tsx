import { useState } from 'react';
import type { Period, ReportsService } from '../../api/src/reports.service';
import { METHODS, type Method, money, useData } from './api';
import { DayBars, ShareRow } from './charts';

type Report = Awaited<ReturnType<ReportsService['sales']>>;
const PERIODS: Record<Period, string> = { 1: 'Today', 7: '7 days', 30: '30 days' };
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const percent = (n: number) => `${Math.round(n * 100)}%`;

function download(report: Report) {
  const quote = (v: string | number) => `"${String(v).replaceAll('"', '""').replace(/^([=+\-@])/, "'$1")}"`;
  const rows = [['Product', 'Sold', 'Sales in R$', 'Ingredients in R$'], ...report.products.map((p) => [p.name, p.quantity, (p.amount_cents / 100).toFixed(2), p.cost_cents === null ? '' : (p.cost_cents / 100).toFixed(2)])];
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`\ufeff${rows.map((r) => r.map(quote).join(',')).join('\r\n')}`], { type: 'text/csv' }));
  link.download = `products-${report.period}-days.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function Reports() {
  const [period, setPeriod] = useState<Period>(7);
  return (
    <>
      <h1>Reports</h1>
      <div className="choices" role="group" aria-label="Period">
        {([1, 7, 30] as const).map((p) => <button key={p} aria-pressed={p === period} onClick={() => setPeriod(p)}>{PERIODS[p]}</button>)}
      </div>
      <Sales key={period} period={period} />
    </>
  );
}

function Sales({ period }: { period: Period }) {
  const { data, error } = useData<Report>(`/office/reports?days=${period}`);
  if (!data) return <p>{error ?? 'Adding it up…'}</p>;
  const sold = data.products.reduce((n, p) => n + p.amount_cents, 0);
  return (
    <>
      <p className="headline"><b>{money(data.total_cents)}</b> in {data.orders} orders, {money(data.average_cents)} each on average.</p>
      {period > 1 && <section className="wide"><h2>Sales by day</h2><DayBars days={data.days} /></section>}
      <section className="wide">
        <h2>Products <button className="quiet" onClick={() => download(data)}>Export CSV</button></h2>
        <div className="scroll">
          <table>
            <thead><tr><th>Product</th><th className="n">Sold</th><th className="n">Sales</th><th className="n">Share</th><th className="n">Ingredients</th><th className="n">Left over</th></tr></thead>
            <tbody>
              {data.products.map((p) => (
                <tr key={p.product_id}>
                  <th>{p.name}</th><td className="n">{p.quantity}</td><td className="n">{money(p.amount_cents)}</td><td className="n">{percent(p.amount_cents / sold)}</td>
                  <td className="n">{p.cost_cents === null ? 'No recipe' : money(p.cost_cents)}</td><td className="n">{p.cost_cents === null ? '' : percent(1 - p.cost_cents / p.amount_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">Products do not include the service charge. Ingredients use the last purchase prices.</p>
      </section>
      <div className="two">
        <section>
          <h2>How guests paid</h2>
          <ul>{data.payments.map((p) => <ShareRow key={p.method} name={METHODS[p.method as Method]} value={`${money(p.amount_cents)}, ${percent(p.amount_cents / data.total_cents)}`} share={p.amount_cents / data.total_cents} />)}</ul>
        </section>
        <section>
          <h2>Cancelled items</h2>
          {data.cancellations.length === 0 && <p className="empty">None since you opened this copy.</p>}
          <ul className="lines">{data.cancellations.map((c, i) => <li key={i}><b>{c.quantity}× {c.product_name}</b>, table {c.table_number}, {money(c.amount_cents)}<em>{c.cancel_reason}, by the {c.cancelled_by}</em></li>)}</ul>
          <h2 className="next">Cash drawers closed</h2>
          {data.closings.length === 0 && <p className="empty">None since you opened this copy.</p>}
          <ul className="lines">{data.closings.map((c) => <li key={c.closed_at}><b>{time.format(new Date(c.closed_at))}</b>, counted {money(c.counted_cents)}<em>{c.difference_cents ? `${money(Math.abs(c.difference_cents))} ${c.difference_cents < 0 ? 'short' : 'over'}` : 'Matches what was expected'}</em></li>)}</ul>
        </section>
      </div>
    </>
  );
}
