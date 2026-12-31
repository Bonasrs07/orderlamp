import { call, type Floor, money, openFor, type Order, type Role, type Table, useAction, useData } from './api';

export function FloorPlan({ role }: { role: Role }) {
  const { data, error } = useData<Floor>('/floor', { live: true });
  const { busy, error: openError, run } = useAction();
  const canOpen = role !== 'cashier';
  const open = (table: number) => run(async () => {
    const order = await call<Order>('POST', '/orders', { table });
    location.hash = `#/order/${order.id}`;
  });

  if (!data) return <p>{error ?? 'Loading the floor…'}</p>;
  const taken = data.tables.filter((t) => t.order_id).length;
  const waiting = data.tables.filter((t) => t.ready > 0).map((t) => t.number);
  return (
    <>
      <h1>Floor</h1>
      <p className="lead">
        {taken} of {data.tables.length} tables taken.
        {waiting.length > 0 && ` Food is ready for table ${waiting.join(' and ')}.`}
      </p>
      {!data.cashOpen && <p className="notice">The cash drawer is closed, so no table can open. The cashier opens it in <b>Cash drawer</b>.</p>}
      {(openError ?? error) && <p className="problem" role="alert">{openError ?? error}</p>}
      <ul className="tables">
        {data.tables.map((t) => (
          <li key={t.number}>
            {t.order_id
              ? <a className={t.ready ? 'table taken lit' : 'table taken'} href={`#/order/${t.order_id}`}><TableFace table={t} /></a>
              : <button className="table" disabled={!canOpen || !data.cashOpen || busy} onClick={() => open(t.number)}><TableFace table={t} canOpen={canOpen} /></button>}
          </li>
        ))}
      </ul>
    </>
  );
}

function TableFace({ table, canOpen }: { table: Table; canOpen?: boolean }) {
  return (
    <>
      <span className="number"><span className="hidden">Table </span>{table.number}</span>
      {table.order_id ? (
        <>
          <span className="total">{money(table.total_cents ?? 0)}</span>
          <span className="state">{table.ready ? `${table.ready} ready to serve` : openFor(table.opened_at!)}</span>
        </>
      ) : (
        <span className="state">{table.seats} seats{canOpen ? ', open table' : ', free'}</span>
      )}
    </>
  );
}
