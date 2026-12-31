// Asks every question to a running copy and grades the answers. Usage: npm run eval -- http://localhost:8787
import { readFileSync } from 'node:fs';
import { grade, summary } from './grade.mjs';

const url = process.argv[2] ?? 'http://localhost:8787';
const post = (path, body, cookie = '') => fetch(`${url}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
const enter = async (role, cookie) => (await post('/session', { role }, cookie)).headers.get('set-cookie').split(';')[0];
const waiter = await enter('waiter');
const manager = await enter('manager', waiter);

// The past sales move with the calendar, so the right number is read from the same copy.
const sold = {};
for (const [name, days] of [['{today}', 1], ['{week}', 7], ['{month}', 30]]) {
  const report = await (await fetch(`${url}/api/office/reports?days=${days}`, { headers: { Cookie: manager } })).json();
  sold[name] = (report.total_cents / 100).toFixed(2);
}
const { questions } = JSON.parse(readFileSync(new URL('questions.json', import.meta.url), 'utf8'));

const results = [];
for (const question of questions) {
  const response = await post('/assistant/questions', { question: question.question }, question.role === 'manager' ? manager : waiter);
  if (!response.ok) throw new Error(`${question.id}: HTTP ${response.status}`);
  const answer = await response.json();
  const right = grade({ ...question, must_include: question.must_include.map((fact) => sold[fact] ?? fact) }, answer);
  results.push({ question, right });
  if (!right) console.log(`${question.id}  ${question.question}\n     ${answer.outcome}: ${answer.answer}`);
}
console.table(summary(results));
