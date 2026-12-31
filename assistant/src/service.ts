import { type Answer, answerLive, answerWithoutModel, type Model, type Now } from './answer';
import { type Section, splitManual } from './manual';

export interface Online {
  model: Model;
  /** Counts one answer for today. False when the day's allowance is over. */
  takeOne(): Promise<boolean>;
}
export type Assistant = (question: string, now: Now) => Promise<Answer>;

const embedText = ({ heading, content }: Section) => `${heading}\n${content}`;

/** Without `online` (Docker, tests), it answers with the closest section of the manual. */
export function createAssistant(manuals: string[], online?: Online): Assistant {
  const sections = manuals.flatMap(splitManual);
  let vectors: Promise<number[][]> | undefined;

  return async (question, now) => {
    if (!online || !(await online.takeOne())) return answerWithoutModel(question, now, sections);
    try {
      // The manual is short, so its vectors are made once per running copy and kept in memory.
      vectors ??= online.model.embed(sections.map(embedText));
      return await answerLive(question, now, sections, await vectors, online.model);
    } catch (error) {
      vectors = undefined;
      console.error(JSON.stringify({ service: 'assistant', event: 'model-failed', reason: String(error).slice(0, 200) }));
      return answerWithoutModel(question, now, sections);
    }
  };
}
