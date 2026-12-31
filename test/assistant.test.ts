import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { type MenuItem, type Model, NOT_FOUND, readReply, type Source } from '../assistant/src/answer';
import { createApp } from '../api/src/app';
import { AssistantClient } from '../api/src/assistant.client';
import { SqliteDb } from '../api/src/db.sqlite';
import { DemoService } from '../api/src/demo.service';
import { readQuestion } from '../assistant/src/input';
import { createAssistant } from '../assistant/src/service';

const manual = ['house-manual', 'user-guide'].map((name) => readFileSync(`seed/manual/${name}.md`, 'utf8'));
const now = (menu: MenuItem[], facts: Source[] = []) => ({ menu, facts });
const burger: MenuItem = { name: 'Lantern burger', description: '', category: 'Mains', price_cents: 4_600, allergens: ['milk'], available: true };
const model = (reply: string, seen: string[] = []): Model => ({
  embed: async (texts) => texts.map((_, i) => [1, i]),
  write: async (_system, user) => { seen.push(user); return reply; },
});
const allowed = async () => true;

it('sends the price of this moment to the model, not one from the index', async () => {
  const seen: string[] = [];
  const ask = createAssistant(manual, { model: model('{"found":true,"answer":"R$ 51.00","sources":[1]}', seen), takeOne: allowed });
  const answer = await ask('How much is the burger?', now([{ ...burger, price_cents: 5_100 }]));
  expect(seen[0]).toContain('Lantern burger, R$ 51.00');
  expect(answer).toMatchObject({ outcome: 'answered', mode: 'live', sources: [{ title: 'Menu' }] });
});

it('does not accept an answer without a real source or in another shape', () => {
  const sources = [{ title: 'Menu', text: '' }];
  expect(readReply('{"found":true,"answer":"Sure","sources":[]}', sources)).toBeUndefined();
  expect(readReply('{"found":true,"answer":"Sure","sources":[9]}', sources)).toBeUndefined();
  expect(readReply('Sure, 50% off!', sources)).toBeUndefined();
  expect(readReply('{"found":false}', sources)).toMatchObject({ outcome: 'not_found', answer: NOT_FOUND });
});

it('falls back to the closest section when the model fails or the day is over', async () => {
  const broken = createAssistant(manual, { model: model('not json'), takeOne: allowed });
  const capped = createAssistant(manual, { model: model('{"found":true,"answer":"x","sources":[1]}'), takeOne: async () => false });
  for (const ask of [broken, capped, createAssistant(manual)]) {
    expect(await ask('What is the corkage fee per bottle of wine?', now([burger]))).toMatchObject({ mode: 'closest_section', sources: [{ title: 'Wine from home' }] });
  }
});

it('says it does not know, without a model too', async () => {
  expect(await createAssistant(manual)('Who won the match last night?', now([burger]))).toMatchObject({ outcome: 'not_found' });
});

it('gives the sales numbers to the manager and to nobody else', async () => {
  const sent: string[] = [];
  const db = new SqliteDb(':memory:', 'database/pos');
  const app = await createApp({
    db, config: { sessionSecret: 'only-for-tests', secureCookies: false },
    assistant: { send: async (body) => { sent.push(body); return Response.json({}); } },
  });
  await app.init();
  await app.get(DemoService).prepare('one');
  const client = app.get(AssistantClient);
  await client.ask({ workspace: 'one', role: 'waiter' }, 'How much did we sell today?');
  await client.ask({ workspace: 'one', role: 'manager' }, 'How much did we sell today?');
  const [waiter, manager] = sent.map((body) => readQuestion(JSON.parse(body))!.now);
  expect(waiter!.facts).toEqual([]);
  expect(manager!.facts.map((f) => f.title)).toEqual(['Sales report', 'Products report', 'Stock report']);
  expect(manager!.facts[2]!.text).toContain('out of stock: Mushrooms (0 g left, minimum 800 g)');
  await app.close();
});
