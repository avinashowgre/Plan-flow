// Usage: node test/run-pdf.mjs <file.pdf>  (uses a pdfjs-dist install from NODE_PATH or local node_modules)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { itemsToLines, extractTasks, prepSessions } from '../src/parser.js';
const require = createRequire(import.meta.url);
let pdfjsPath = process.env.PDFJS;
for (const c of ['pdfjs-dist/legacy/build/pdf.mjs', 'pdfjs-dist/legacy/build/pdf.js']) { if (pdfjsPath) break; try { pdfjsPath = require.resolve(c); } catch {} }
const mod = await import(pdfjsPath);
const pdfjs = mod.getDocument ? mod : mod.default;
const data = new Uint8Array(readFileSync(process.argv[2]));
const doc = await pdfjs.getDocument({ data }).promise;
let lines = [];
for (let p = 1; p <= doc.numPages; p++) { const tc = await (await doc.getPage(p)).getTextContent(); lines.push(...itemsToLines(tc.items)); }
console.log('--- lines ---'); lines.forEach((l) => console.log(l));
const r = extractTasks(lines, { today: process.env.TODAY || '2026-12-13', source: 'sample.pdf' });
const extra = prepSessions(r.tasks);
console.log(`--- ${r.tasks.length} tasks + ${extra.length} prep sessions ---`);
[...r.tasks, ...extra].sort((a,b)=>a.date.localeCompare(b.date)).forEach((t) => console.log(t.date, t.time.padEnd(5), t.category.padEnd(10), t.title));
