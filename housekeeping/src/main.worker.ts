import type { D1Database, RateLimit } from '@cloudflare/workers-types';

interface Env { DB: D1Database; WRITES: RateLimit }
const KEEP_DAYS = 2;

export default {
  /** Counts one change for an address. The answer is 204 while it is inside the limit and 429 after that. */
  async fetch(request: Request, { WRITES }: Env) {
    const { success } = await WRITES.limit({ key: await request.text() });
    return new Response(null, { status: success ? 204 : 429 });
  },
  /** Once a day, visitors' copies older than two days go away. The other tables follow through foreign keys. */
  async scheduled(_event: unknown, { DB }: Env) {
    const limit = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
    const { meta } = await DB.prepare('delete from workspaces where created_at < ?').bind(limit).run();
    console.log(JSON.stringify({ service: 'housekeeping', job: 'remove-old-copies', removed: meta.changes }));
  },
};
