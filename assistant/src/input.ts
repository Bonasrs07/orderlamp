import type { Now } from './answer';

/** The API already checked the question and wrote the rest. This refuses anything else before it costs an AI call. */
export function readQuestion(body: unknown): { question: string; now: Now } | undefined {
  const { question, menu, facts } = (body ?? {}) as { question?: unknown; menu?: unknown; facts?: unknown };
  if (typeof question !== 'string' || question.length < 3 || question.length > 300) return undefined;
  if (!Array.isArray(menu) || menu.length > 200 || !Array.isArray(facts) || facts.length > 5) return undefined;
  return { question, now: { menu, facts } as Now };
}
