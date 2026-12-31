import { expect, it } from 'vitest';
import { payment, visitor, Visitor } from './client';

it('asks for a role first', async () => {
  const stranger = new Visitor();
  expect((await stranger.call('GET', '/session')).body).toEqual({ role: null });
  expect((await stranger.call('GET', '/floor')).status).toBe(401);
});

it('gives each role only its own work', async () => {
  const user = await visitor('waiter');
  const { order_id } = (await user.call('GET', '/floor')).body.tables.find((t: any) => t.order_id);
  expect((await user.call('POST', `/orders/${order_id}/payments`, payment(100))).status).toBe(403);
  expect((await user.call('GET', '/cash')).status).toBe(403);
  await user.as('kitchen');
  expect((await user.call('POST', '/orders', { table: 1 })).status).toBe(403);
});

it('refuses a cookie changed by hand', async () => {
  const user = await visitor('waiter');
  user.cookie = user.cookie.replace('.waiter.', '.manager.');
  expect((await user.call('GET', '/floor')).status).toBe(401);
});

it('keeps each visitor in a private copy', async () => {
  const [one, other] = await Promise.all([visitor('manager'), visitor('manager')]);
  const { order_id } = (await one.call('GET', '/floor')).body.tables.find((t: any) => t.order_id);
  expect((await other.call('GET', `/orders/${order_id}`)).status).toBe(404);
  expect((await other.call('POST', `/orders/${order_id}/payments`, payment(100))).status).toBe(404);
});

it('starts with a dinner service in progress, and once per visitor', async () => {
  const user = await visitor('waiter');
  await user.as('manager');
  const { cashOpen, tables } = (await user.call('GET', '/floor')).body;
  expect(cashOpen).toBe(true);
  expect(tables.filter((t: any) => t.order_id).map((t: any) => [t.number, t.ready])).toEqual([[2, 2], [6, 0], [9, 0]]);
});
