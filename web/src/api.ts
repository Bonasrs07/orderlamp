import { useCallback, useEffect, useRef, useState } from 'react';
import type { Answer } from '../../assistant/src/answer';
import type { MenuItem } from '../../api/src/menu.service';
import type { Totals } from '../../api/src/orders.service';
import type { Role } from '../../api/src/session';

export type { Answer, MenuItem, Role };
export type Method = 'cash' | 'card' | 'pix';
export type ItemStatus = 'queued' | 'preparing' | 'ready' | 'served' | 'cancelled';
export interface Table { number: number; seats: number; order_id: string | null; opened_at: string | null; total_cents: number | null; ready: number }
export interface Floor { cashOpen: boolean; tables: Table[] }
export interface OrderItem { id: string; product_name: string; unit_price_cents: number; quantity: number; note: string; status: ItemStatus; cancel_reason: string | null }
export interface Order {
  id: string; table_number: number; status: 'open' | 'closed' | 'cancelled'; opened_at: string; items: OrderItem[];
  payments: { id: string; method: Method; amount_cents: number }[]; totals: Totals;
}
export interface Ticket { id: string; product_name: string; quantity: number; note: string; status: 'queued' | 'preparing' | 'ready'; sent_at: string; ready_at: string | null; table_number: number }
export interface Cash {
  open: { opened_at: string; opening_float_cents: number; open_tables: number; received: { method: Method; payments: number; amount_cents: number }[] } | null;
  last: { closed_at: string; expected_cents: number; counted_cents: number; difference_cents: number } | null;
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    .catch(() => { throw new Error('No connection. Check the internet and try again.'); });
  const reply = (await response.json().catch(() => ({ message: 'The server did not answer as expected. Try again.' }))) as T & { message?: string };
  if (!response.ok) throw new Error(reply.message ?? 'Something went wrong. Try again.');
  return reply;
}

const REFRESH_MS = 4_000;

/** Loads a path and, with `live`, asks again every few seconds while the tab is visible. */
export function useData<T>(path: string, { live = false } = {}) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const version = useRef(0);

  const set = useCallback((next: T) => {
    version.current++; // an older answer still on its way must not undo what the user just did
    setData(next);
    setError(undefined);
  }, []);

  const reload = useCallback(async () => {
    const asked = ++version.current;
    try {
      const next = await call<T>('GET', path);
      if (asked === version.current) { setData(next); setError(undefined); }
    } catch (problem) {
      if (asked === version.current) setError((problem as Error).message);
    }
  }, [path]);

  useEffect(() => {
    void reload();
    if (!live) return;
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload, live]);

  return { data, error, set, reload };
}

/** Runs one change at a time, so a double tap sends one request, and keeps the message when it fails. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const running = useRef(false);
  const run = useCallback(async (action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, error, run };
}

const brl = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'BRL' });
export const money = (cents: number) => brl.format(cents / 100);
export const amountText = (cents: number) => (cents / 100).toFixed(2);
/** Accepts 46, 46.9 and 46,90. Anything else is not an amount. */
export function readAmount(text: string): number | undefined {
  const match = text.trim().match(/^(\d{1,5})(?:[.,](\d{1,2}))?$/);
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : undefined;
}
export const minutesSince = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
export const openFor = (iso: string) => (minutesSince(iso) ? `Open for ${minutesSince(iso)} min` : 'Just opened');
export const METHODS: Record<Method, string> = { card: 'Card', cash: 'Cash', pix: 'Pix' };
