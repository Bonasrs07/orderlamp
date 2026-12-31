import { describe, expect, it } from 'vitest';
import { payment, visitor, type Visitor } from './client';

async function openTable(who: Visitor, items: object[] = [{ productId: 'lantern-burger', quantity: 1 }], table = 1) {
  const { body } = await who.call('POST', '/orders', { table });
  return items.length ? (await who.call('POST', `/orders/${body.id}/items`, { items })).body : body;
}

describe('orders', () => {
  it('adds up the bill with the optional 10% and copies the price of the day', async () => {
    const order = await openTable(await visitor('waiter'), [{ productId: 'lantern-burger', quantity: 2 }, { productId: 'lime-soda', quantity: 1 }]);
    expect(order.totals).toMatchObject({ items_cents: 10_600, service_cents: 1_060, total_cents: 11_660, due_cents: 11_660 });
    expect(order.items.map((i: any) => i.status)).toEqual(['queued', 'ready']); // drinks skip the kitchen
  });

  it('opens a table only once when two waiters tap together', async () => {
    const waiter = await visitor('waiter');
    const replies = await Promise.all([1, 2, 3].map(() => waiter.call('POST', '/orders', { table: 4 })));
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('refuses a product that is not on the menu and a quantity out of range', async () => {
    const waiter = await visitor('waiter');
    const { id } = await openTable(waiter, []);
    for (const item of [{ productId: 'pizza', quantity: 1 }, { productId: 'lime-soda', quantity: 0 }, { productId: 'lime-soda', quantity: 1.5 }]) {
      expect((await waiter.call('POST', `/orders/${id}/items`, { items: [item] })).status).toBe(400);
    }
  });

  it('lets the waiter cancel only what the kitchen has not started', async () => {
    const user = await visitor('waiter');
    const order = await openTable(user);
    const item = order.items[0].id;
    await (await user.as('kitchen')).call('POST', `/kitchen/${item}/start`);
    await user.as('waiter');
    const refused = await user.call('POST', `/orders/${order.id}/items/${item}/cancel`, { reason: 'Guest gave up' });
    expect(refused).toMatchObject({ status: 409, body: { message: 'The kitchen has started this item. Ask the manager to cancel it.' } });
    await user.as('manager');
    const allowed = await user.call('POST', `/orders/${order.id}/items/${item}/cancel`, { reason: 'Guest gave up' });
    expect(allowed.body.totals.total_cents).toBe(0);
    expect((await user.call('POST', `/orders/${order.id}/items/${item}/cancel`, { reason: '  ' })).status).toBe(400);
  });

  it('moves an item through the kitchen once, even with two cooks', async () => {
    const user = await visitor('waiter');
    const order = await openTable(user);
    const item = order.items[0].id;
    await user.as('kitchen');
    const taps = await Promise.all([user.call('POST', `/kitchen/${item}/start`), user.call('POST', `/kitchen/${item}/start`)]);
    expect(taps.map((t) => t.status).sort()).toEqual([200, 409]);
    await user.call('POST', `/kitchen/${item}/ready`);
    await user.as('waiter');
    expect((await user.call('POST', `/orders/${order.id}/items/${item}/serve`)).body.items[0].status).toBe('served');
  });

  it('keeps cooking what was paid before it was ready', async () => {
    const user = await visitor('manager');
    const order = await openTable(user);
    const paid = await user.call('POST', `/orders/${order.id}/payments`, payment(order.totals.due_cents));
    expect(paid.body.status).toBe('closed');
    const queue = (await user.call('GET', '/kitchen')).body;
    expect(queue.some((i: any) => i.id === order.items[0].id)).toBe(true);
  });

  it('discards only an empty order', async () => {
    const waiter = await visitor('waiter');
    const empty = await openTable(waiter, []);
    expect((await waiter.call('DELETE', `/orders/${empty.id}`)).body.status).toBe('cancelled');
    const full = await openTable(waiter);
    expect((await waiter.call('DELETE', `/orders/${full.id}`)).status).toBe(409);
  });
});

describe('payments', () => {
  it('charges once when the same request arrives twice', async () => {
    const user = await visitor('manager');
    const { id } = await openTable(user);
    const half = payment(2_000);
    const replies = await Promise.all([user.call('POST', `/orders/${id}/payments`, half), user.call('POST', `/orders/${id}/payments`, half)]);
    expect(replies.map((r) => r.status)).toEqual([201, 201]);
    expect((await user.call('GET', `/orders/${id}`)).body.totals).toMatchObject({ paid_cents: 2_000, payment_count: 1 });
  });

  it('never takes more than what is due, with two cashiers at the same time', async () => {
    const user = await visitor('manager');
    const { id, totals } = await openTable(user);
    const replies = await Promise.all([1, 2].map(() => user.call('POST', `/orders/${id}/payments`, payment(totals.due_cents))));
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('splits into up to six payments, and the sixth has to settle the bill', async () => {
    const user = await visitor('manager');
    const { id } = await openTable(user); // 50.60 with service
    for (let i = 0; i < 5; i++) expect((await user.call('POST', `/orders/${id}/payments`, payment(1_000))).status).toBe(201);
    expect((await user.call('POST', `/orders/${id}/payments`, payment(30))).status).toBe(409);
    expect((await user.call('POST', `/orders/${id}/payments`, payment(60, 'pix'))).body.status).toBe('closed');
  });

  it('locks the service charge and cancellations after the first payment', async () => {
    const user = await visitor('manager');
    const order = await openTable(user);
    expect((await user.call('PATCH', `/orders/${order.id}/service`, { percent: 0 })).body.totals.total_cents).toBe(4_600);
    await user.call('POST', `/orders/${order.id}/payments`, payment(1_000));
    expect((await user.call('PATCH', `/orders/${order.id}/service`, { percent: 10 })).status).toBe(409);
    expect((await user.call('POST', `/orders/${order.id}/items/${order.items[0].id}/cancel`, { reason: 'Too late' })).status).toBe(409);
  });
});
