import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { json } from 'node:stream/consumers';
import { readQuestion } from './input';
import { createAssistant } from './service';

/** The Docker version has no AI model and no account to configure: it answers with the closest section of the manual. */
const ask = createAssistant(['house-manual', 'user-guide'].map((name) => readFileSync(`seed/manual/${name}.md`, 'utf8')));
const port = Number(process.env.PORT ?? 3001);

createServer(async (request, response) => {
  const send = (status: number, body: unknown) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  if (request.method === 'GET' && request.url === '/health') return send(200, { ok: true });
  if (request.method !== 'POST' || request.url !== '/questions') return send(404, { message: 'Not found' });
  const input = readQuestion(await json(request).catch(() => undefined));
  if (!input) return send(400, { message: 'Invalid question.' });
  send(200, await ask(input.question, input.now));
}).listen(port, () => console.log(`Assistant is on http://localhost:${port}`));
