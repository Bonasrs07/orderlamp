import { expect, it } from 'vitest';
import { payment, visitor, type Visitor } from './client';

async function payEverything(user: Visitor, method: string) {
  const { tables } = (await user.call('GET', '/floor')).body;
  let total = 0;
  for (const { order_id, total_cents } of tables.filter((t: any) => t.order_id)) {
    total += total_cents;
    await user.call('POST', `/orders/${order_id}/payments`, payment(total_cents, method));
  }
  return total;
}

it('does not close while a table is open', async () => {
  const cashier = await visitor('cashier');
  expect(await cashier.call('POST', '/cash/close', { countedCents: 0 })).toMatchObject({ status: 409, body: { message: 'The drawer cannot close: 3 table(s) still open.' } });
});

it('shows the expected amount only after the count, and only cash changes it', async () => {
  const cashier = await visitor('cashier');
  const { tables } = (await cashier.call('GET', '/floor')).body;
  const first = tables.find((t: any) => t.order_id);
  await cashier.call('POST', `/orders/${first.order_id}/payments`, payment(first.total_cents, 'cash'));
  await payEverything(cashier, 'card');
  const before = (await cashier.call('GET', '/cash')).body;
  expect(JSON.stringify(before.open)).not.toContain('expected');
  const { last, open } = (await cashier.call('POST', '/cash/close', { countedCents: 20_000 })).body;
  expect(open).toBeNull();
  expect(last).toMatchObject({ expected_cents: 20_000 + first.total_cents, difference_cents: -first.total_cents });
});

it('opens one drawer at a time, and no table opens without it', async () => {
  const manager = await visitor('manager');
  expect((await manager.call('POST', '/cash/open', { floatCents: 100 })).status).toBe(409);
  await payEverything(manager, 'pix');
  await manager.call('POST', '/cash/close', { countedCents: 20_000 });
  expect((await manager.call('POST', '/orders', { table: 1 })).body.message).toBe('Open the cash drawer before opening a table.');
  expect((await manager.call('POST', '/cash/open', { floatCents: 5_000 })).body.open.opening_float_cents).toBe(5_000);
});
