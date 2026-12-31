import { describe, expect, it } from 'vitest';
import { slotOf } from '../api/src/reports.service';
import { payment, visitor, type Visitor } from './client';

const office = (user: Visitor, path: string) => user.call('GET', `/office/${path}`).then((r) => r.body);
async function sell(user: Visitor, items: object[], table = 1) {
  const { body: order } = await user.call('POST', '/orders', { table });
  const { body } = await user.call('POST', `/orders/${order.id}/items`, { items });
  return (await user.call('POST', `/orders/${order.id}/payments`, payment(body.totals.due_cents))).body;
}

it('is for the manager only', async () => {
  const user = await visitor('cashier');
  for (const path of ['overview', 'reports?days=7', 'products', 'stock']) expect((await user.call('GET', `/office/${path}`)).status).toBe(403);
});

describe('stock', () => {
  it('takes the recipe out when the bill is settled, once', async () => {
    const user = await visitor('manager');
    const before = await office(user, 'stock/buns');
    const { body: order } = await user.call('POST', '/orders', { table: 1 });
    const { body } = await user.call('POST', `/orders/${order.id}/items`, { items: [{ productId: 'lantern-burger', quantity: 3 }] });
    expect((await office(user, 'stock/buns')).balance).toBe(before.balance); // sent, not paid yet
    const half = Math.floor(body.totals.due_cents / 2);
    await user.call('POST', `/orders/${order.id}/payments`, payment(half));
    const last = payment(body.totals.due_cents - half);
    await Promise.all([user.call('POST', `/orders/${order.id}/payments`, last), user.call('POST', `/orders/${order.id}/payments`, last)]);
    const after = await office(user, 'stock/buns');
    expect(after.balance).toBe(before.balance - 3);
    expect(after.moves[0]).toMatchObject({ kind: 'sale', quantity: -3, table_number: 1 });
  });

  it('leaves a cancelled item on the shelf, and never stops a sale', async () => {
    const user = await visitor('manager');
    expect((await office(user, 'stock/mushrooms')).status).toBe('out');
    const { body: order } = await user.call('POST', '/orders', { table: 1 });
    const { body } = await user.call('POST', `/orders/${order.id}/items`, { items: [{ productId: 'mushroom-rice', quantity: 1 }, { productId: 'lantern-burger', quantity: 1 }] });
    const burger = body.items.find((i: any) => i.product_name === 'Lantern burger');
    const { body: smaller } = await user.call('POST', `/orders/${order.id}/items/${burger.id}/cancel`, { reason: 'Guest gave up' });
    expect((await user.call('POST', `/orders/${order.id}/payments`, payment(smaller.totals.due_cents))).body.status).toBe('closed');
    expect((await office(user, 'stock/mushrooms')).balance).toBe(-160);
    expect((await office(user, 'stock/patties')).balance).toBe(9);
  });

  it('records a purchase with its price, and a count as a difference with a reason', async () => {
    const user = await visitor('manager');
    const bought = (await user.call('POST', '/office/stock/mushrooms/purchases', { quantity: 2_000, paidCents: 14_000 })).body;
    expect(bought).toMatchObject({ balance: 2_000, unit_cost_cents: 7_000, status: 'ok' });
    const counted = (await user.call('POST', '/office/stock/mushrooms/counts', { counted: 1_900, reason: 'Some went bad' })).body;
    expect(counted.balance).toBe(1_900);
    expect(counted.moves[0]).toMatchObject({ kind: 'count', quantity: -100, note: 'Some went bad' });
    expect((await user.call('POST', '/office/stock/mushrooms/counts', { counted: 5, reason: '' })).status).toBe(400);
    expect((await user.call('POST', '/office/stock/gold/counts', { counted: 5, reason: 'None here' })).status).toBe(404);
  });
});

describe('menu', () => {
  it('changes a price without touching what was already ordered', async () => {
    const user = await visitor('manager');
    const { body: order } = await user.call('POST', '/orders', { table: 1 });
    await user.call('POST', `/orders/${order.id}/items`, { items: [{ productId: 'lantern-burger', quantity: 1 }] });
    await user.call('PATCH', '/office/products/lantern-burger', { priceCents: 5_000 });
    const { body } = await user.call('POST', `/orders/${order.id}/items`, { items: [{ productId: 'lantern-burger', quantity: 1 }] });
    expect(body.items.map((i: any) => i.unit_price_cents)).toEqual([4_600, 5_000]);
  });

  it('takes a dish off the menu for new orders', async () => {
    const user = await visitor('manager');
    await user.call('PATCH', '/office/products/mushroom-rice', { available: false });
    const { body: order } = await user.call('POST', '/orders', { table: 1 });
    expect((await user.call('POST', `/orders/${order.id}/items`, { items: [{ productId: 'mushroom-rice', quantity: 1 }] })).status).toBe(400);
  });

  it('adds a product that can be sold, and refuses a repeated name', async () => {
    const user = await visitor('manager');
    const product = { name: 'Banana split', category: 'Desserts', priceCents: 3_000 };
    const list = (await user.call('POST', '/office/products', product)).body;
    const added = list.find((p: any) => p.name === 'Banana split');
    expect(added).toMatchObject({ cost_cents: null, available: true });
    expect((await sell(user, [{ productId: added.id, quantity: 1 }])).status).toBe('closed');
    expect((await user.call('POST', '/office/products', product)).status).toBe(409);
  });

  it('keeps costs away from the order screen, and one copy away from another', async () => {
    const [user, other] = await Promise.all([visitor('manager'), visitor('waiter')]);
    await user.call('PATCH', '/office/products/lantern-burger', { priceCents: 9_900 });
    const menu = (await other.call('GET', '/menu')).body;
    expect(menu.find((p: any) => p.id === 'lantern-burger').price_cents).toBe(4_600);
    expect(menu[0]).not.toHaveProperty('cost_cents');
  });
});

describe('reports', () => {
  it('adds what was sold now to the past, and every view of the period agrees', async () => {
    const user = await visitor('manager');
    const before = await office(user, 'reports?days=7');
    const sold = await sell(user, [{ productId: 'lime-tart', quantity: 2 }]);
    const after = await office(user, 'reports?days=7');
    expect(after.total_cents - before.total_cents).toBe(sold.totals.total_cents);
    expect(after.orders - before.orders).toBe(1);
    expect(after.days).toHaveLength(7);
    const sum = (rows: any[], field: string) => rows.reduce((n, r) => n + r[field], 0);
    expect(sum(after.days, 'total_cents')).toBe(after.total_cents);
    expect(sum(after.payments, 'amount_cents')).toBe(after.total_cents);
    expect((await user.call('GET', '/office/reports?days=5')).status).toBe(400);
  });

  it('keeps the closed day closed: no past sales on Mondays', () => {
    expect(slotOf('2026-12-28') % 7).toBe(0);
    expect(slotOf('2027-01-02') % 7).toBe(5);
  });

  it('shows what needs a hand, and stops when it is solved', async () => {
    const user = await visitor('manager');
    const texts = async () => (await office(user, 'overview')).attention.map((a: any) => a.text).join('\n');
    expect(await texts()).toMatch(/Table 2 has 2 items ready[\s\S]*Out of stock: Mushrooms[\s\S]*Table 9 is open for more than an hour/);
    await user.call('POST', '/office/stock/mushrooms/purchases', { quantity: 5_000 });
    expect(await texts()).not.toContain('Mushrooms');
  });
});
