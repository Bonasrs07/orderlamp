import { type FormEvent, useState } from 'react';
import type { ManagedItem } from '../../api/src/menu.service';
import { amountText, call, money, readAmount, useAction, useData } from './api';

const CATEGORIES = ['Starters', 'Mains', 'Desserts', 'Drinks'];
const COST_LIMIT = 0.35;

export function MenuManager() {
  const { data, error, set } = useData<ManagedItem[]>('/office/products');
  const { busy, error: actionError, run } = useAction();
  const [editing, setEditing] = useState<string>();
  if (!data) return <p>{error ?? 'Loading the menu…'}</p>;

  const save = (method: string, path: string, body: object) => run(async () => {
    set(await call(method, `/office/products${path}`, body));
    setEditing(undefined);
  });
  return (
    <>
      <h1>Menu</h1>
      <p className="lead">A new price counts from the next order. Ingredients above {COST_LIMIT * 100}% of the price are marked.</p>
      {(actionError ?? error) && <p className="problem" role="alert">{actionError ?? error}</p>}
      {editing === 'new'
        ? <ProductForm busy={busy} onSave={(product) => save('POST', '', product)} onClose={() => setEditing(undefined)} />
        : <button className="add" onClick={() => setEditing('new')}>Add a product</button>}
      {CATEGORIES.map((category) => (
        <section key={category} className="wide">
          <h2>{category}</h2>
          <ul className="products">
            {data.filter((p) => p.category === category).map((p) => editing === p.id ? (
              <li key={p.id} className="editing"><ProductForm product={p} busy={busy} onSave={(change) => save('PATCH', `/${p.id}`, change)} onClose={() => setEditing(undefined)} /></li>
            ) : (
              <li key={p.id} className={p.available ? '' : 'off'}>
                <span className="what">{p.name}<em>{p.available ? p.description : 'Off the menu'}</em></span>
                <span className="price">{money(p.price_cents)}</span>
                <Cost product={p} />
                <span className="actions">
                  <button className="quiet" onClick={() => setEditing(p.id)} aria-label={`Edit ${p.name}`}>Edit</button>
                  <button className="quiet" disabled={busy} onClick={() => save('PATCH', `/${p.id}`, { available: !p.available })} aria-label={`${p.available ? 'Take off' : 'Put back'} ${p.name}`}>{p.available ? 'Take off' : 'Put back'}</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Cost({ product: { cost_cents: cost, price_cents: price } }: { product: ManagedItem }) {
  if (cost === null) return <span className="cost">No recipe</span>;
  const share = cost / price;
  return <span className={share > COST_LIMIT ? 'cost high' : 'cost'}>Ingredients {money(cost)}, {Math.round(share * 100)}%</span>;
}

function ProductForm({ product, busy, onSave, onClose }: { product?: ManagedItem; busy: boolean; onSave: (values: object) => void; onClose: () => void }) {
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [price, setPrice] = useState(product ? amountText(product.price_cents) : '');
  const [category, setCategory] = useState(product?.category ?? 'Mains');
  const priceCents = readAmount(price);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (priceCents) onSave(product ? { name, description, priceCents } : { name, description, priceCents, category });
  };
  return (
    <form className="product" onSubmit={submit}>
      <label>Name<input autoFocus required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Price in R$<input required inputMode="decimal" value={price} aria-invalid={price !== '' && !priceCents} onChange={(e) => setPrice(e.target.value)} /></label>
      {!product && <label>Category<select value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>}
      <label className="long">Description<input maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <span className="actions"><button disabled={busy || !priceCents || name.trim().length < 2}>Save</button><button type="button" className="quiet" onClick={onClose}>Cancel</button></span>
    </form>
  );
}
