import { type FormEvent, useState } from 'react';
import { call, type Cash, METHODS, money, openFor, readAmount, useAction, useData } from './api';

export function CashDrawer() {
  const { data, error, set } = useData<Cash>('/cash', { live: true });
  const { busy, error: actionError, run } = useAction();
  const [amount, setAmount] = useState('');
  if (!data) return <p>{error ?? 'Loading the drawer…'}</p>;

  const { open, last } = data;
  const cents = readAmount(amount);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (cents === undefined) return;
    void run(async () => {
      set(open ? await call('POST', '/cash/close', { countedCents: cents }) : await call('POST', '/cash/open', { floatCents: cents }));
      setAmount('');
    });
  };
  return (
    <>
      <h1>Cash drawer</h1>
      {(actionError ?? error) && <p className="problem" role="alert">{actionError ?? error}</p>}
      <div className="drawer">
        <section>
          {open ? (
            <>
              <h2>{openFor(open.opened_at)}</h2>
              <dl className="sums">
                <div><dt>Started with</dt><dd>{money(open.opening_float_cents)}</dd></div>
                {open.received.map((r) => <div key={r.method}><dt>{METHODS[r.method]}, {r.payments} {r.payments === 1 ? 'payment' : 'payments'}</dt><dd>{money(r.amount_cents)}</dd></div>)}
              </dl>
              {open.received.length === 0 && <p className="empty">No payments yet.</p>}
            </>
          ) : last ? (
            <>
              <h2>{last.difference_cents === 0 ? 'Closed, and the count matches' : `Closed, ${money(Math.abs(last.difference_cents))} ${last.difference_cents < 0 ? 'short' : 'over'}`}</h2>
              <dl className="sums">
                <div><dt>Expected in cash</dt><dd>{money(last.expected_cents)}</dd></div>
                <div><dt>Counted</dt><dd>{money(last.counted_cents)}</dd></div>
              </dl>
            </>
          ) : <h2>Closed</h2>}
        </section>
        <section>
          <h2>{open ? 'Close the drawer' : 'Open the drawer'}</h2>
          <p>{!open ? 'Tables can open once the drawer has its change.'
            : open.open_tables ? `${open.open_tables} ${open.open_tables === 1 ? 'table is' : 'tables are'} still open. Settle them first.`
            : 'Count the cash before looking at any total. The expected amount shows up after you close.'}</p>
          <form onSubmit={submit}>
            <label>{open ? 'Cash counted, in R$' : 'Change in the drawer, in R$'}<input inputMode="decimal" value={amount} placeholder="200.00" onChange={(event) => setAmount(event.target.value)} /></label>
            <button disabled={busy || cents === undefined || Boolean(open?.open_tables)}>{open ? 'Close the drawer' : 'Open the drawer'}</button>
          </form>
        </section>
      </div>
    </>
  );
}
