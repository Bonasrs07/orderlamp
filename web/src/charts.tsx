import type { Day } from '../../api/src/reports.service';
import { money } from './api';

const short = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
const dayName = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Sales by day, one color, always from zero. Every bar says its value to the mouse, the keyboard and the screen reader. */
export function DayBars({ days }: { days: Day[] }) {
  const highest = Math.max(1, ...days.map((d) => d.total_cents));
  const few = days.length <= 7;
  return (
    <ol className={few ? 'bars' : 'bars many'}>
      {days.map((d, i) => {
        const date = new Date(d.date);
        const today = i === days.length - 1;
        const label = `${dayName.format(date)}${today ? ', today' : ''}: ${d.total_cents ? `${money(d.total_cents)} in ${d.orders} orders` : 'closed'}`;
        return (
          <li key={d.date} tabIndex={0} aria-label={label} data-tip={label}>
            {few && <span className="value">{d.total_cents ? money(d.total_cents).replace(/\.\d\d$/, '') : 'Closed'}</span>}
            <span className="bar" style={{ height: `${(d.total_cents / highest) * 100}%` }} />
            <span className="day">{few ? (today ? 'Today' : short.format(date)) : date.getUTCDay() === 1 ? date.getUTCDate() : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** A row with its share of the total as a thin bar under the name. */
export function ShareRow({ name, value, share }: { name: string; value: string; share: number }) {
  return (
    <li className="share"><span>{name}</span><span className="price">{value}</span><span className="track"><span style={{ width: `${share * 100}%` }} /></span></li>
  );
}
