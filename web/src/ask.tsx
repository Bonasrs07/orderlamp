import { type FormEvent, useState } from 'react';
import { type Answer, call, type Role, useAction } from './api';

const EXAMPLES = ['Can a guest bring their own wine?', 'What is in the Lantern burger?', 'Como divido a conta?'];
const MANAGER_EXAMPLES = ['How much did we sell today?', 'What do I need to buy?', 'Which dish leaves the most after ingredients?', 'Qual foi o melhor dia da semana?'];

export function Ask({ role }: { role: Role }) {
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<{ id: number; question: string; answer: Answer }[]>([]);
  const { busy, error, run } = useAction();
  const ask = (text: string) => run(async () => {
    const answer = await call<Answer>('POST', '/assistant/questions', { question: text });
    setAnswers((all) => [{ id: Date.now(), question: text, answer }, ...all]);
    setQuestion('');
  });
  const submit = (event: FormEvent) => { event.preventDefault(); void ask(question.trim()); };

  return (
    <>
      <h1>Assistant</h1>
      <p className="lead">{role === 'manager' ? 'Ask about sales, products, stock, the menu, house rules or how to use the system.' : 'Ask about the menu, house rules or how to use the system.'} Every answer shows its source. English or Portuguese.</p>
      <form className="ask" onSubmit={submit}>
        <label className="hidden" htmlFor="question">Question</label>
        <input id="question" value={question} minLength={3} maxLength={300} required placeholder="What does a guest pay to bring a cake?" onChange={(event) => setQuestion(event.target.value)} />
        <button disabled={busy || question.trim().length < 3}>{busy ? 'Looking…' : 'Ask'}</button>
      </form>
      {error && <p className="problem" role="alert">{error}</p>}
      {answers.length === 0 && <p className="examples">{(role === 'manager' ? [...MANAGER_EXAMPLES, EXAMPLES[0]!] : EXAMPLES).map((e) => <button key={e} className="quiet" disabled={busy} onClick={() => ask(e)}>{e}</button>)}</p>}
      <ul className="answers" aria-live="polite">
        {answers.map(({ id, question: asked, answer }) => (
          <li key={id}>
            <h2>{asked}</h2>
            {answer.mode === 'closest_section' && answer.outcome === 'answered' && <p className="fine">The AI model is off right now. This is the part of the manual, menu or reports with the most words in common.</p>}
            <p className={`text ${answer.mode}`}>{answer.answer}</p>
            {answer.sources.map((s) => (
              <details key={s.title}><summary>Source: {s.title}</summary><p>{s.text}</p></details>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}
