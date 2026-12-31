import { call, minutesSince, type Role, type Ticket, useAction, useData } from './api';

const COLUMNS = [
  { status: 'queued', title: 'Waiting', empty: 'No new orders.', action: 'start', button: 'Start' },
  { status: 'preparing', title: 'Cooking', empty: 'Nothing on the stove.', action: 'ready', button: 'Ready to serve' },
  { status: 'ready', title: 'Ready to serve', empty: 'Nothing waiting for a waiter.', action: '', button: '' },
] as const;

export function Kitchen({ role }: { role: Role }) {
  const { data, error, set, reload } = useData<Ticket[]>('/kitchen', { live: true });
  const { busy, error: moveError, run } = useAction();
  const cooks = role !== 'waiter';
  const move = (ticket: Ticket, action: string) => run(async () => {
    try {
      set(await call('POST', `/kitchen/${ticket.id}/${action}`));
    } catch (problem) {
      await reload(); // somebody else moved it: show where it is now
      throw problem;
    }
  });

  if (!data) return <p>{error ?? 'Loading the kitchen…'}</p>;
  return (
    <>
      <h1>Kitchen</h1>
      {(moveError ?? error) && <p className="problem" role="alert">{moveError ?? error}</p>}
      <div className="pass">
        {COLUMNS.map((column) => {
          const tickets = data.filter((t) => t.status === column.status);
          return (
            <section key={column.status} className={column.status} aria-label={column.title}>
              <h2>{column.title} <span>{tickets.length}</span></h2>
              {tickets.length === 0 && <p className="empty">{column.empty}</p>}
              <ul>
                {tickets.map((t) => (
                  <li key={t.id} className={t.status === 'ready' ? 'ticket lit' : 'ticket'}>
                    <p className="where"><b>Table {t.table_number}</b><time>{minutesSince(t.ready_at ?? t.sent_at)} min{t.ready_at ? ' waiting' : ''}</time></p>
                    <p className="dish"><b>{t.quantity}×</b> {t.product_name}</p>
                    {t.note && <p className="note">{t.note}</p>}
                    {cooks && column.action && <button disabled={busy} onClick={() => move(t, column.action)}>{column.button}</button>}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
