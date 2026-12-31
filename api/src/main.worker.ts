import type { D1Database, ExecutionContext, Fetcher, Request as WorkerRequest } from '@cloudflare/workers-types';
import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { createApp } from './app';
import { D1Db } from './db.d1';

interface Env { DB: D1Database; ASSISTANT: Fetcher; HOUSEKEEPING: Fetcher; SESSION_SECRET?: string }
const { DB, ASSISTANT, HOUSEKEEPING, SESSION_SECRET } = env as unknown as Env;
if (!SESSION_SECRET) throw new Error('SESSION_SECRET is missing.');

const ready = createApp({
  db: new D1Db(DB),
  config: { sessionSecret: SESSION_SECRET, secureCookies: true },
  assistant: {
    send: (body) => ASSISTANT.fetch('https://assistant/questions', { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }) as unknown as Promise<Response>,
  },
}).then((app) => app.listen(8080)).then(() => httpServerHandler({ port: 8080 }));

/** Runs inside Pages, only for /api. Pages serves the screens by itself. */
export default {
  /** One visitor cannot use up the free daily quota of the demo. Reads are cheap and stay out of the limit. */
  async fetch(request: WorkerRequest, workerEnv: unknown, context: ExecutionContext) {
    if (request.method !== 'GET') {
      const { status } = await HOUSEKEEPING.fetch('https://housekeeping/changes', { method: 'POST', body: request.headers.get('CF-Connecting-IP') ?? 'local' });
      if (status === 429) return Response.json({ statusCode: 429, message: 'Too many changes in a minute. Wait a little and try again.' }, { status: 429 });
    }
    return (await ready).fetch(request, workerEnv, context);
  },
};
