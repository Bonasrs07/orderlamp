import type { Section } from './manual';

const COMMON = new Set('a an and are as at be by can do does for from how i if in is it of on or our own someone that the their they this to us we what when where which who with you your'.split(' '));
const stem = (word: string) => word.replace(/(ing|ies|es|ed|s)$/, '');
const words = (text: string) =>
  (text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !COMMON.has(w)).map(stem);

/** Word search (BM25). Exact terms and numbers count, but it does not know that "lights went out" means a power cut. */
export function wordScores(question: string, sections: Section[]): number[] {
  const documents = sections.map((s) => [...words(s.heading), ...words(s.heading), ...words(s.content)]);
  const average = documents.reduce((n, d) => n + d.length, 0) / documents.length;
  const asked = [...new Set(words(question))];
  return documents.map((document) => asked.reduce((score, word) => {
    const times = document.filter((w) => w === word).length;
    if (!times) return score;
    const containing = documents.filter((d) => d.includes(word)).length;
    const rarity = Math.log(1 + (documents.length - containing + 0.5) / (containing + 0.5));
    return score + (rarity * times * 2.2) / (times + 1.2 * (0.25 + (0.75 * document.length) / average));
  }, 0));
}

/** Meaning search. Works across languages, so a question in Portuguese finds a section in English. */
export function meaningScores(question: number[], sections: number[][]): number[] {
  const length = (v: number[]) => Math.hypot(...v);
  return sections.map((s) => s.reduce((sum, value, i) => sum + value * question[i]!, 0) / (length(s) * length(question)));
}

const ranking = (scores: number[]) => scores.map((score, index) => ({ score, index })).filter((s) => s.score > 0).sort((a, b) => b.score - a.score);

/** Joins the two lists by position, because their scores are not on the same scale (reciprocal rank fusion). */
export function bestSections(lists: number[][], limit: number): number[] {
  const points = new Map<number, number>();
  for (const scores of lists) {
    ranking(scores).forEach(({ index }, position) => points.set(index, (points.get(index) ?? 0) + 1 / (60 + position)));
  }
  return [...points].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([index]) => index);
}
