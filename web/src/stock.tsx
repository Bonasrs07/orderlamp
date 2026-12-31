import { type FormEvent, useState } from 'react';
import type { StockItem, StockStatus } from '../../api/src/stock.service';
import { call, money, readAmount, useAction, useData } from './api';

type Unit = StockItem['unit'];
interface Move { id: string; kind: 'opening' | 'purchase' | 'count' | 'sale'; quantity: number; note: string; created_at: string; table_number: number | null }
type Detail = StockItem & { moves: Move[]; products: { name: string; quantity: number }[] };

const STATUS: Record<StockStatus, string> = { out: 'Out', low: 'Low', ok: 'Enough' };
const BIG: Record<Unit, string> = { g: 'kg', ml: 'L', un: 'unit' };
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const amount = (n: number, unit: Unit) =>
  unit === 'un' ? `${n}` : Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${BIG[unit]}` : `${n} ${unit}`;

export function Stock({ id }: { id?: string }) {
  return id ? <StockDetail key={id} id={id} /> : <StockList />;
}

function StockList() {
  const { data, error } = useData<StockItem[]>('/office/stock', { live: true });
  if (!data) return <p>{error ?? 'Loading the stock…'}</p>;
  const order: StockStatus[] = ['out', 'low', 'ok'];
  const short = data.filter((s) => s.status !== 'ok').length;
  return (
    <>
      <h1>Stock</h1>
      <p className="lead">{short ? `${short} items need buying.` : 'Everything is above the minimum.'} Paid orders take their ingredients out by themselves.</p>
      {error && <p className="problem" role="alert">{error}</p>}
      <div className="scroll wide">
        <table className="stock">
          <thead><tr><th>Item</th><th>Status</th><th className="n">On the shelf</th><th className="n extra">Minimum</th><th className="n extra">Last price</th></tr></thead>
          <tbody>
            {[...data].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)).map((s) => (
              <tr key={s.id}>
                <th><a href={`#/stock/${s.id}`}>{s.name}</a></th><td><span className={`badge ${s.status}`}>{STATUS[s.status]}</span></td>
                <td className="n">{amount(s.balance, s.unit)}</td><td className="n extra">{amount(s.minimum, s.unit)}</td><td className="n extra">{money(s.unit_cost_cents)} / {BIG[s.unit]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function describe(move: Move) {
  switch (move.kind) {
    case 'opening': return 'Start of the day';
    case 'purchase': return 'Purchase';
    case 'sale': return `Sold at table ${move.table_number}`;
    case 'count': return `Count: ${move.note}`;
  }
}

function StockDetail({ id }: { id: string }) {
  const { data, error, set } = useData<Detail>(`/office/stock/${id}`);
  const { busy, error: actionError, run } = useAction();
  const save = (path: string, body: object) => run(async () => set(await call('POST', `/office/stock/${id}/${path}`, body)));
  if (!data) return <p>{error ?? 'Loading…'} <a href="#/stock">Back to the stock</a></p>;
  return (
    <>
      <p className="back"><a href="#/stock">Back to the stock</a></p>
      <h1>{data.name}</h1>
      <p className="headline"><b>{amount(data.balance, data.unit)}</b> on the shelf <span className={`badge ${data.status}`}>{STATUS[data.status]}</span></p>
      <p className="lead">
        Minimum {amount(data.minimum, data.unit)}. Last price {money(data.unit_cost_cents)} per {BIG[data.unit]}.
        {data.products.length > 0 && ` Goes into ${data.products.map((p) => `${p.name} (${amount(p.quantity, data.unit)})`).join(', ')}.`}
      </p>
      {data.balance < 0 && <p className="notice">More was sold than recorded. Count the shelf to put it right.</p>}
      {(actionError ?? error) && <p className="problem" role="alert">{actionError ?? error}</p>}
      <div className="two">
        <div>
          <PurchaseForm key={`p${data.moves[0]?.id}`} unit={data.unit} busy={busy} save={(body) => save('purchases', body)} />
          <CountForm key={`c${data.moves[0]?.id}`} unit={data.unit} busy={busy} save={(body) => save('counts', body)} />
        </div>
        <section>
          <h2>What changed</h2>
          <ul className="moves">
            {data.moves.map((m) => <li key={m.id}><time>{time.format(new Date(m.created_at))}</time><span>{describe(m)}</span><span className="price">{m.quantity > 0 ? '+' : ''}{amount(m.quantity, data.unit)}</span></li>)}
          </ul>
        </section>
      </div>
    </>
  );
}

const whole = (text: string) => (/^\d{1,7}$/.test(text.trim()) ? Number(text) : undefined);
const unitName = (unit: Unit) => (unit === 'un' ? 'units' : unit);

function PurchaseForm({ unit, busy, save }: { unit: Unit; busy: boolean; save: (body: object) => void }) {
  const [quantity, setQuantity] = useState('');
  const [paid, setPaid] = useState('');
  const [amountIn, paidCents] = [whole(quantity), readAmount(paid)];
  const ready = Boolean(amountIn) && (paid === '' || Boolean(paidCents));
  const submit = (event: FormEvent) => { event.preventDefault(); if (ready) save({ quantity: amountIn, paidCents }); };
  return (
    <form className="stack" onSubmit={submit}>
      <h2>Record a purchase</h2>
      <label>Quantity, in {unitName(unit)}<input inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
      <label>Total paid in R$, optional<input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} /></label>
      <button disabled={busy || !ready}>Add to the stock</button>
    </form>
  );
}

function CountForm({ unit, busy, save }: { unit: Unit; busy: boolean; save: (body: object) => void }) {
  const [counted, setCounted] = useState('');
  const [reason, setReason] = useState('');
  const amountCounted = whole(counted);
  const ready = amountCounted !== undefined && reason.trim().length >= 3;
  const submit = (event: FormEvent) => { event.preventDefault(); if (ready) save({ counted: amountCounted, reason }); };
  return (
    <form className="stack" onSubmit={submit}>
      <h2>Correct with a count</h2>
      <label>On the shelf now, in {unitName(unit)}<input inputMode="numeric" value={counted} onChange={(e) => setCounted(e.target.value)} /></label>
      <label>Reason<input maxLength={200} value={reason} placeholder="Dropped, went bad, miscounted" onChange={(e) => setReason(e.target.value)} /></label>
      <button disabled={busy || !ready}>Save the count</button>
    </form>
  );
}
