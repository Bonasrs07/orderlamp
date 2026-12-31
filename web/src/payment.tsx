import { useState } from 'react';
import type { Totals } from '../../api/src/orders.service';
import { amountText, METHODS, type Method, money, readAmount } from './api';

const MAX_PAYMENTS = 6;

export function Payment({ totals, busy, pay }: { totals: Totals; busy: boolean; pay: (payment: { method: Method; amountCents: number; requestId: string }) => Promise<void> }) {
  const due = totals.due_cents;
  const [method, setMethod] = useState<Method>('card');
  const [amount, setAmount] = useState(amountText(due));
  // Lives as long as this bill amount: tapping again after a lost connection is the same payment, not a new one.
  const [requestId] = useState(() => crypto.randomUUID());
  const cents = readAmount(amount);
  const left = MAX_PAYMENTS - totals.payment_count;
  const problem = !cents ? 'Type an amount, such as 46.90.'
    : cents > due ? `Only ${money(due)} is left to pay.`
    : left === 1 && cents < due ? 'This is the last of six payments, so it has to settle the bill.' : undefined;

  return (
    <form className="payment" onSubmit={(event) => { event.preventDefault(); if (cents && !problem) void pay({ method, amountCents: cents, requestId }); }}>
      <fieldset>
        <legend>Pay with</legend>
        {(Object.keys(METHODS) as Method[]).map((m) => (
          <label key={m}><input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} />{METHODS[m]}</label>
        ))}
      </fieldset>
      <label>Amount in R$<input inputMode="decimal" value={amount} aria-invalid={Boolean(problem)} onChange={(event) => setAmount(event.target.value)} /></label>
      {left > 1 && (
        <p className="split">Split what is left by
          {[2, 3, 4].filter((n) => n <= left).map((n) => <button key={n} type="button" className="quiet" onClick={() => setAmount(amountText(Math.ceil(due / n)))}>{n}</button>)}
        </p>
      )}
      {problem && <p className="problem">{problem}</p>}
      <button disabled={busy || Boolean(problem)}>{cents === due ? 'Take payment and close' : `Take ${cents ? money(cents) : 'payment'}`}</button>
    </form>
  );
}
