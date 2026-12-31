import type { Ai } from '@cloudflare/workers-types';
import type { Model } from './answer';

const EMBED = '@cf/baai/bge-m3'; // 1024 numbers per text, many languages in the same space
const WRITE = '@cf/google/gemma-4-26b-a4b-it';

export function workersAi(ai: Ai): Model {
  const run = (model: string, input: unknown) => (ai as unknown as { run(m: string, i: unknown): Promise<unknown> }).run(model, input);
  return {
    async embed(texts) {
      return ((await run(EMBED, { text: texts })) as { data: number[][] }).data;
    },
    async write(system, user) {
      const reply = (await run(WRITE, {
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        temperature: 0, max_tokens: 300, chat_template_kwargs: { enable_thinking: false },
      })) as { choices?: { message?: { content?: string } }[] };
      return reply.choices?.[0]?.message?.content ?? '';
    },
  };
}
