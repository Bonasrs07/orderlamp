import { useEffect, useState } from 'react';
import { call, type Role, useAction, useData } from './api';
import { Ask } from './ask';
import { CashDrawer } from './cash';
import { FloorPlan } from './floor';
import { Guide } from './guide';
import { Kitchen } from './kitchen';
import { MenuManager } from './menu';
import { OrderScreen } from './order';
import { Overview } from './overview';
import { Reports } from './reports';
import { Stock } from './stock';

const ROLES: { role: Role; name: string; does: string }[] = [
  { role: 'manager', name: 'Manager', does: 'Sees everything: sales, menu, stock and the whole service. Start here.' },
  { role: 'waiter', name: 'Waiter', does: 'Opens tables, sends orders and serves what is ready.' },
  { role: 'kitchen', name: 'Kitchen', does: 'Starts each dish and puts it under the lamp.' },
  { role: 'cashier', name: 'Cashier', does: 'Splits and closes bills, then counts the drawer.' },
];
interface Screen { id: string; name: string; roles: Role[] }
const everyone: Role[] = ['manager', 'waiter', 'kitchen', 'cashier'];
const GROUPS: { name: string; screens: Screen[] }[] = [
  { name: 'Back office', screens: [
    { id: 'today', name: 'Today', roles: ['manager'] },
    { id: 'reports', name: 'Reports', roles: ['manager'] },
    { id: 'menu', name: 'Menu', roles: ['manager'] },
    { id: 'stock', name: 'Stock', roles: ['manager'] },
  ] },
  { name: 'Service', screens: [
    { id: 'floor', name: 'Floor', roles: ['manager', 'waiter', 'cashier'] },
    { id: 'kitchen', name: 'Kitchen', roles: ['manager', 'kitchen', 'waiter'] },
    { id: 'cash', name: 'Cash drawer', roles: ['manager', 'cashier'] },
  ] },
  { name: 'Help', screens: [
    { id: 'ask', name: 'Assistant', roles: everyone },
    { id: 'guide', name: 'Guide', roles: everyone },
  ] },
];

function useAddress() {
  const [address, setAddress] = useState(location.hash.slice(2));
  useEffect(() => {
    const update = () => setAddress(location.hash.slice(2));
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return address.split('/');
}

const Mark = () => (
  <svg className="mark" viewBox="0 0 32 30" aria-hidden="true"><path d="M16 0v8M8 17l3.5-9h9L24 17z" /><path className="mark-light" d="M8 19h16l4 11H4z" /></svg>
);

export function App() {
  const { data: session, error, set, reload } = useData<{ role: Role | null }>('/session');
  const [screen, detail] = useAddress();
  const [menuOpen, setMenuOpen] = useState(false);
  const { busy, error: roleError, run } = useAction();
  const choose = (role: Role) => run(async () => {
    set(await call('POST', '/session', { role }));
    location.hash = '';
  });

  if (error) return <main className="start"><p className="problem">{error}</p><button onClick={reload}>Try again</button></main>;
  if (!session) return <main className="start"><p>Opening the restaurant…</p></main>;
  if (!session.role) {
    return (
      <main className="start">
        <h1><Mark />Orderlamp</h1>
        <p className="lead">A till, a kitchen screen and a back office for restaurants, with an assistant that reads the numbers. Pick a role at Lantern & Lime.</p>
        <ul className="roles">
          {ROLES.map(({ role, name, does }) => (
            <li key={role}><button disabled={busy} onClick={() => choose(role)}><strong>{name}</strong><span>{does}</span></button></li>
          ))}
        </ul>
        {roleError && <p className="problem" role="alert">{roleError}</p>}
        <p className="fine">This is a demo. The restaurant, the menu and every number are fictional. You work in a private copy, deleted after two days. You can change roles at any time.</p>
      </main>
    );
  }

  const role = session.role;
  const groups = GROUPS.map((g) => ({ ...g, screens: g.screens.filter((s) => s.roles.includes(role)) })).filter((g) => g.screens.length);
  const screens = groups.flatMap((g) => g.screens);
  const onOrder = screen === 'order' && Boolean(detail) && role !== 'kitchen';
  const current = onOrder ? 'floor' : (screens.find((s) => s.id === screen) ?? screens[0]!).id;
  return (
    <div className="shell">
      <header className="side">
        <p className="brand"><Mark />Orderlamp</p>
        <p className="tag">Demo, fictional data</p>
        <button className="toggle" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? 'Close' : 'Screens'}</button>
        <div className={menuOpen ? 'side-body open' : 'side-body'}>
          <label className="role">Working as
            <select value={role} disabled={busy} onChange={(event) => choose(event.target.value as Role)}>
              {ROLES.map((r) => <option key={r.role} value={r.role}>{r.name}</option>)}
            </select>
          </label>
          <nav aria-label="Screens">
            {groups.map((g) => (
              <div key={g.name}>
                <h2>{g.name}</h2>
                {g.screens.map((s) => <a key={s.id} href={`#/${s.id}`} aria-current={s.id === current ? 'page' : undefined} onClick={() => setMenuOpen(false)}>{s.name}</a>)}
              </div>
            ))}
          </nav>
          <a className="code" href="https://github.com/Bonasrs07/orderlamp">Read the code</a>
        </div>
      </header>
      <main className="page" key={role}>
        {roleError && <p className="problem" role="alert">{roleError}</p>}
        {onOrder ? <OrderScreen key={detail} id={detail!} role={role} />
          : current === 'today' ? <Overview />
          : current === 'reports' ? <Reports />
          : current === 'menu' ? <MenuManager />
          : current === 'stock' ? <Stock id={screen === 'stock' ? detail : undefined} />
          : current === 'floor' ? <FloorPlan role={role} />
          : current === 'kitchen' ? <Kitchen role={role} />
          : current === 'cash' ? <CashDrawer />
          : current === 'guide' ? <Guide />
          : <Ask role={role} />}
      </main>
    </div>
  );
}
