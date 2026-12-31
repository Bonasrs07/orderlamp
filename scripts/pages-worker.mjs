// Pages runs one file, dist/web/_worker.js, and only accepts Node modules written with "node:".
import { readFileSync, writeFileSync } from 'node:fs';
import { builtinModules } from 'node:module';

const bundle = readFileSync('dist/worker/main.worker.js', 'utf8');
const prefixed = bundle.replace(/(\bfrom|\bimport)\s*"([a-z_/0-9]+)"/g, (all, word, name) => (builtinModules.includes(name) ? `${word}"node:${name}"` : all));
writeFileSync('dist/web/_worker.js', prefixed.replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n'));
