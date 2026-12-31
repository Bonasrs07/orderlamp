import { resolve } from 'node:path';
import { afterAll } from 'vitest';
import { createApp } from '../api/src/app';
import { SqliteDb } from '../api/src/db.sqlite';
import type { Role } from '../api/src/session';

/** TEST_URL runs the same tests against another copy, for example `wrangler dev` with a local D1. */
let baseUrl = process.env.TEST_URL ?? '';
if (!baseUrl) {
  const app = await createApp({
    db: new SqliteDb(':memory:', resolve('database/pos')),
    config: { sessionSecret: 'only-for-tests', secureCookies: false },
    assistant: { send: async () => { throw new Error('offline'); } },
  });
  await app.listen(0);
  baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
  afterAll(() => app.close());
}

export interface Reply<T> { status: number; body: T }
/** One visitor. `as` changes the role and keeps the same private workspace. */
export class Visitor {
  cookie = '';
  /** Each visitor comes from another address, as on the internet, so the limit per visitor does not mix tests. */
  private readonly address = `2001:db8::${Math.floor(Math.random() * 65_536).toString(16)}:${Math.floor(Math.random() * 65_536).toString(16)}`;

  async call<T = any>(method: string, path: string, body?: unknown): Promise<Reply<T>> {
    const response = await fetch(`${baseUrl}/api${path}`, {
      method, headers: { Cookie: this.cookie, 'CF-Connecting-IP': this.address, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0]!;
    return { status: response.status, body: (await response.json()) as T };
  }

  async as(role: Role) {
    await this.call('POST', '/session', { role });
    return this;
  }
}

export const visitor = (role: Role) => new Visitor().as(role);
export const payment = (amountCents: number, method = 'card') => ({ method, amountCents, requestId: crypto.randomUUID() });
