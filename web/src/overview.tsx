import type { ReportsService } from '../../api/src/reports.service';
import { money, useData } from './api';
import { DayBars, ShareRow } from './charts';

type OverviewData = Awaited<ReturnType<ReportsService['overview']>>;

export function Overview() {
  const { data, error } = useData<OverviewData>('/office/overview', { live: true });
  if (!data) return <p>{error ?? 'Loading today…'}</p>;
  const { today, open, days, top, attention } = data;
  const best = Math.max(1, ...top.map((p) => p.amount_cents));
  return (
    <>
      <h1>Today</h1>
      <p className="headline"><b>{money(today.total_cents)}</b> sold in {today.orders} orders, {money(today.average_cents)} each on average.</p>
      <p className="lead">{open.tables ? `${money(open.total_cents)} more is on ${open.tables} open ${open.tables === 1 ? 'table' : 'tables'}.` : 'No table is open.'}</p>
      {error && <p className="problem" role="alert">{error}</p>}
      <div className="two">
        <section>
          <h2>Needs a hand</h2>
          {attention.length === 0 && <p className="empty">Nothing right now.</p>}
          <ul className="attention">
            {attention.map((a) => <li key={a.text}><a href={`#/${a.link}`}>{a.text}</a></li>)}
          </ul>
        </section>
        <section>
          <h2>Best sellers, last 7 days</h2>
          <ul>{top.map((p) => <ShareRow key={p.product_id} name={p.name} value={money(p.amount_cents)} share={p.amount_cents / best} />)}</ul>
        </section>
      </div>
      <section className="wide">
        <h2>Sales, last 7 days</h2>
        <DayBars days={days} />
      </section>
    </>
  );
}
