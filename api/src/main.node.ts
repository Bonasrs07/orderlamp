import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app';
import { SqliteDb } from './db.sqlite';

const { PORT = '3000', DATABASE_FILE = 'orderlamp.sqlite', ASSISTANT_URL = 'http://localhost:3001', SESSION_SECRET } = process.env;
if (!SESSION_SECRET) throw new Error('Set SESSION_SECRET to a long random value.');

const app = await createApp({
  db: new SqliteDb(DATABASE_FILE, resolve('database/pos')),
  config: { sessionSecret: SESSION_SECRET, secureCookies: false },
  assistant: { send: (body) => fetch(`${ASSISTANT_URL}/questions`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }) },
});
const screens = resolve('dist/web');
if (existsSync(screens)) app.use(express.static(screens));
await app.listen(Number(PORT));
console.log(`Orderlamp is on http://localhost:${PORT}`);
