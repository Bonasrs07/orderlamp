import type { Ai, D1Database } from '@cloudflare/workers-types';
import manual from '../../seed/manual/house-manual.md';
import guide from '../../seed/manual/user-guide.md';
import { readQuestion } from './input';
import { type Assistant, createAssistant } from './service';
import { workersAi } from './workers-ai';

interface Env { AI?: Ai; DB: D1Database; LIVE_ANSWERS_PER_DAY: number }
let assistant: Assistant | undefined;

/** One statement checks and counts, so two questions at the same moment cannot pass the limit together. */
async function takeOne({ DB, LIVE_ANSWERS_PER_DAY }: Env) {
  const { meta } = await DB.prepare(
    `insert into daily_usage values (?, 1) on conflict (day) do update set answers = answers + 1 where answers < ?`,
  ).bind(new Date().toISOString().slice(0, 10), LIVE_ANSWERS_PER_DAY).run();
  return meta.changes > 0;
}

/** Has no public address: only the POS API reaches it, through a service binding. */
export default {
  async fetch(request: Request, env: Env) {
    const { pathname } = new URL(request.url);
    if (request.method !== 'POST' || pathname !== '/questions') return new Response('Not found', { status: 404 });
    const input = readQuestion(await request.json().catch(() => undefined));
    if (!input) return Response.json({ message: 'Invalid question.' }, { status: 400 });
    assistant ??= createAssistant([manual, guide], env.AI && { model: workersAi(env.AI), takeOne: () => takeOne(env) });
    const start = Date.now();
    const answer = await assistant(input.question, input.now);
    console.log(JSON.stringify({ service: 'assistant', mode: answer.mode, outcome: answer.outcome, ms: Date.now() - start }));
    return Response.json(answer);
  },
};
