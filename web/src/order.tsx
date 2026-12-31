import { useState } from 'react';
import { call, type ItemStatus, type MenuItem, METHODS, money, openFor, type Order, type OrderItem, type Role, useAction, useData } from './api';
import { Payment } from './payment';

const STATUS: Record<ItemStatus, string> = { queued: 'Waiting', preparing: 'Cooking', ready: 'Ready', served: 'Served', cancelled: 'Cancelled' };
type Act = (method: string, path: string, body?: unknown) => Promise<void>;

export function OrderScreen({ id, role }: { id: string; role: Role }) {
  const { data: order, error, set, reload } = useData<Order>(`/orders/${id}`, { live: true });
  const { busy, error: actionError, run } = useAction();
  const serves = role !== 'cashier';
  const charges = role !== 'waiter';
  const act: Act = (method, path, body) => run(async () => {
    try {
      set(await call(method, `/orders/${id}${path}`, body));
    } catch (problem) {
      await reload();
      throw problem;
    }
  });

  if (!order) return <p>{error ?? 'Loading the order…'} <a href="#/floor">Back to the floor</a></p>;
  const isOpen = order.status === 'open';
  const active = order.items.filter((i) => i.status !== 'cancelled');
  const { totals } = order;
  return (
    <>
      <p className="back"><a href="#/floor">Back to the floor</a></p>
      <h1>Table {order.table_number}</h1>
      <p className="lead">
        {isOpen ? `${openFor(order.opened_at)}.` : order.status === 'closed' ? 'Paid and closed. The table is free again.' : 'Discarded. The table is free again.'}
      </p>
      {(actionError ?? error) && <p className="problem" role="alert">{actionError ?? error}</p>}
      <div className={isOpen && serves ? 'order' : 'order single'}>
        {isOpen && serves && <Menu busy={busy} send={(items) => act('POST', '/items', { items })} />}
        <section className="bill" aria-label="Bill">
          <h2>Bill</h2>
          {order.items.length === 0 && <p className="empty">Nothing ordered yet. Pick dishes from the menu.</p>}
          <ul>
            {order.items.map((item) => <BillLine key={item.id} item={item} role={role} isOpen={isOpen} hasPayment={totals.payment_count > 0} busy={busy} act={act} />)}
          </ul>
          {active.length > 0 && (
            <dl className="sums">
              <div><dt>Items</dt><dd>{money(totals.items_cents)}</dd></div>
              <div>
                <dt>Service, {totals.service_percent}%, optional</dt>
                <dd>{money(totals.service_cents)}</dd>
              </div>
              {order.payments.map((p) => <div key={p.id} className="paid"><dt>Paid by {METHODS[p.method].toLowerCase()}</dt><dd>−{money(p.amount_cents)}</dd></div>)}
              <div className="due"><dt>{isOpen ? 'Left to pay' : 'Total paid'}</dt><dd>{money(isOpen ? totals.due_cents : totals.paid_cents)}</dd></div>
            </dl>
          )}
          {isOpen && charges && active.length > 0 && (
            <>
              {totals.payment_count === 0 && (
                <button className="quiet" disabled={busy} onClick={() => act('PATCH', '/service', { percent: totals.service_percent ? 0 : 10 })}>
                  {totals.service_percent ? 'Remove the service charge' : 'Add the 10% service charge'}
                </button>
              )}
              <Payment key={totals.due_cents} totals={totals} busy={busy} pay={(payment) => act('POST', '/payments', payment)} />
            </>
          )}
          {isOpen && serves && active.length === 0 && <button className="quiet" disabled={busy} onClick={() => act('DELETE', '')}>Opened by mistake? Free the table</button>}
        </section>
      </div>
    </>
  );
}

function BillLine({ item, role, isOpen, hasPayment, busy, act }: { item: OrderItem; role: Role; isOpen: boolean; hasPayment: boolean; busy: boolean; act: Act }) {
  const [reason, setReason] = useState<string>();
  const cancellable = isOpen && !hasPayment && item.status !== 'cancelled' && (role === 'manager' || (role === 'waiter' && item.status === 'queued'));
  return (
    <li className={item.status}>
      <span className="what"><b>{item.quantity}×</b> {item.product_name}{item.note && <em>{item.note}</em>}{item.cancel_reason && <em>{item.cancel_reason}</em>}</span>
      <span className="price">{money(item.unit_price_cents * item.quantity)}</span>
      <span className="status">{STATUS[item.status]}</span>
      <span className="actions">
        {item.status === 'ready' && role !== 'cashier' && <button disabled={busy} onClick={() => act('POST', `/items/${item.id}/serve`)}>Mark as served</button>}
        {cancellable && reason === undefined && <button className="quiet" onClick={() => setReason('')}>Cancel item</button>}
      </span>
      {cancellable && reason !== undefined && (
        <form onSubmit={(event) => { event.preventDefault(); void act('POST', `/items/${item.id}/cancel`, { reason }); }}>
          <label>Reason<input autoFocus value={reason} minLength={3} maxLength={200} required onChange={(event) => setReason(event.target.value)} /></label>
          <button disabled={busy || reason.trim().length < 3}>Cancel item</button>
          <button type="button" className="quiet" onClick={() => setReason(undefined)}>Keep it</button>
        </form>
      )}
    </li>
  );
}

interface Pick { quantity: number; note: string }

function Menu({ busy, send }: { busy: boolean; send: (items: object[]) => Promise<void> }) {
  const { data: menu, error } = useData<MenuItem[]>('/menu');
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  if (!menu) return <section className="menu"><p>{error ?? 'Loading the menu…'}</p></section>;

  const change = (id: string, next: Partial<Pick>) => setPicks((all) => ({ ...all, [id]: { quantity: 0, note: '', ...all[id], ...next } }));
  const chosen = menu.filter((m) => (picks[m.id]?.quantity ?? 0) > 0);
  const count = chosen.reduce((n, m) => n + picks[m.id]!.quantity, 0);
  return (
    <section className="menu" aria-label="Menu">
      {[...new Set(menu.map((m) => m.category))].map((category) => (
        <div key={category}>
          <h2>{category}</h2>
          <ul>
            {menu.filter((m) => m.category === category).map((m) => {
              const { quantity, note } = picks[m.id] ?? { quantity: 0, note: '' };
              return (
                <li key={m.id} className={m.available ? (quantity ? 'picked' : '') : 'off'}>
                  <span className="what">{m.name}<em>{!m.available ? 'Off the menu right now' : [m.description, m.allergens.length > 0 && `Has ${m.allergens.join(', ')}`].filter(Boolean).join('. ')}</em></span>
                  <span className="price">{money(m.price_cents)}</span>
                  <span className="stepper">
                    {quantity > 0 && <><button aria-label={`One less ${m.name}`} onClick={() => change(m.id, { quantity: quantity - 1 })}>−</button><output>{quantity}</output></>}
                    <button aria-label={`Add ${m.name}`} disabled={!m.available || quantity >= 99} onClick={() => change(m.id, { quantity: quantity + 1 })}>+</button>
                  </span>
                  {quantity > 0 && <input className="note" aria-label={`Note for ${m.name}`} placeholder="Note, such as an allergy" maxLength={200} value={note} onChange={(event) => change(m.id, { note: event.target.value })} />}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {count > 0 && <div className="send">
        <button disabled={busy} onClick={() => void send(chosen.map((m) => ({ productId: m.id, ...picks[m.id] }))).then(() => setPicks({}))}>
          Send {count} {count === 1 ? 'item' : 'items'}
        </button>
      </div>}
    </section>
  );
}
