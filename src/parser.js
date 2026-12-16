// Turns the text of any dated document (syllabus, project plan, schedule, agenda, bill list) into tasks.
// Pure functions only, so it runs (and is tested) in Node as well as on the phone.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const ORD = '(?:st|nd|rd|th)?';

const RE = {
  monthDay: new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})${ORD}(?:,?\\s+(\\d{4}))?\\b`, 'i'),
  dayMonth: new RegExp(`\\b(\\d{1,2})${ORD}\\s+(?:of\\s+)?${MON}\\.?(?:,?\\s+(\\d{4}))?\\b`, 'i'),
  iso: /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/,
  numeric: /(?<![\d/.])(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?(?![\d/])/,
  week: /\b(?:week|wk)\.?\s*(\d{1,2})\b/i,
  weekday: /\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b\.?/i,
  time12: /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=\s|$|[^a-z])/i,
  time24: /\b([01]?\d|2[0-3]):([0-5]\d)\b/,
  noon: /\b(noon|midnight)\b/i,
};

const WEEKDAY_INDEX = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };

const NOTE_HEADER = /^(notes?|comments?|details|location|where|remarks|description|info)$/i;
const HEADER_WORD = /^(item|items|date|dates|day|days|week|wk|time|when|what|where|location|topic|topics|item|items|task|tasks|event|events|meeting|meetings|reading|readings|assignment|assignments|deadline|deadlines|due|notes?|description|details|owner|status|session|module|unit|activity|activities|schedule|agenda|tbd|tba|n\/a|-+)$/i;

export const CATEGORIES = ['deadline', 'exam', 'meeting', 'event', 'reading', 'prep', 'task'];

const CAT_RE = {
  exam: /\b(exams?|midterm|mid-term|final exam|finals|quiz|test|assessment|certification|board exam)\b/i,
  dueish: /\b(due|deadline|submit|submission|hand in|turn in|expires?|expiry|renew|renewal|pay|payment|bill|invoice|file by|filing|apply by|application|rsvp)\b/i,
  deadline: /\b(assignment|homework|hw\s?\d*|problem set|report|essay|paper|proposal|draft|tax(es)?|return|form|paperwork|registration)\b/i,
  meeting: /\b(meeting|call|sync|stand-?up|1:1|one-on-one|interview|zoom|teams|webinar|conference|workshop|class|lecture|seminar|training|lab|tutorial|office hours)\b/i,
  event: /\b(event|appointment|appt|doctor|dentist|clinic|checkup|check-up|party|birthday|anniversary|wedding|launch|trip|flight|travel|holiday|vacation|ceremony|concert|game|match|visit|check-?in|reservation|deliver(y|ies)|pickup|pick-up|move|moving|tour|photo|photoshoot|shoot)\b/i,
  reading: /\b(?:(?:read|reading|readings|chapter|chapters|pages?|article|textbook|book)\b|(?:ch|chap|pp)\.)/i,
  prep: /\b(review|study|prepare|prep|practice|rehearse|revision|revise)\b/i,
};

// ---------- date helpers (local dates as YYYY-MM-DD strings) ----------
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const mondayOf = (s) => { const d = fromYmd(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); };
const validDate = (y, m, d) => { if (m < 1 || m > 12 || d < 1 || d > 31) return null; const dt = new Date(y, m - 1, d); return dt.getMonth() === m - 1 ? ymd(dt) : null; };

function inferYear(m, d, ref) {
  const refD = fromYmd(ref);
  let y = refD.getFullYear();
  let cand = new Date(y, m - 1, d);
  const diff = (cand - refD) / 864e5;
  if (diff < -75) y += 1; else if (diff > 290) y -= 1;
  return y;
}
const monthIndex = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** Finds the first date in a string. Returns { date, match, index } or null. */
export function findDate(text, { ref, order = 'MDY' }) {
  const hits = [];
  let m;
  if ((m = RE.iso.exec(text))) hits.push({ i: m.index, s: m[0], date: validDate(+m[1], +m[2], +m[3]), inf: false });
  if ((m = RE.monthDay.exec(text))) { const mo = monthIndex(m[1]); const y = m[3] ? +m[3] : inferYear(mo, +m[2], ref); hits.push({ i: m.index, s: m[0], date: validDate(y, mo, +m[2]), inf: !m[3] }); }
  if ((m = RE.dayMonth.exec(text))) { const mo = monthIndex(m[2]); const y = m[3] ? +m[3] : inferYear(mo, +m[1], ref); hits.push({ i: m.index, s: m[0], date: validDate(y, mo, +m[1]), inf: !m[3] }); }
  if ((m = RE.numeric.exec(text))) {
    const a = +m[1], b = +m[2];
    const [mo, d] = order === 'DMY' ? [b, a] : [a, b];
    let y = m[3] ? +m[3] : null;
    if (y !== null && y < 100) y += 2000;
    if (y === null) y = inferYear(mo, d, ref);
    // A bare "3/4" with no year is only trusted if it is a plausible date and not part of "pp. 3/4"
    const date = validDate(y, mo, d);
    if (date) hits.push({ i: m.index, s: m[0], date, inf: !m[3] });
  }
  const ok = hits.filter((h) => h.date).sort((a, b) => a.i - b.i);
  return ok.length ? { date: ok[0].date, match: ok[0].s, index: ok[0].i, inferred: ok[0].inf } : null;
}

export function findTime(text) {
  let m;
  if ((m = RE.time12.exec(text))) {
    let h = +m[1] % 12; const min = m[2] ? +m[2] : 0;
    if (/p/i.test(m[3])) h += 12;
    if (h < 24 && min < 60) return { time: `${pad(h)}:${pad(min)}`, match: m[0] };
  }
  if ((m = RE.time24.exec(text))) return { time: `${pad(+m[1])}:${m[2]}`, match: m[0] };
  if ((m = RE.noon.exec(text))) return { time: /noon/i.test(m[1]) ? '12:00' : '23:59', match: m[0] };
  return null;
}

export function categorize(text) {
  if (CAT_RE.exam.test(text)) return CAT_RE.prep.test(text) ? 'prep' : 'exam';
  if (CAT_RE.dueish.test(text) && !CAT_RE.reading.test(text.replace(CAT_RE.dueish, ''))) return 'deadline';
  if (CAT_RE.meeting.test(text)) return 'meeting';
  if (CAT_RE.event.test(text)) return 'event';
  if (CAT_RE.deadline.test(text)) return 'deadline';
  if (CAT_RE.reading.test(text)) return 'reading';
  if (CAT_RE.prep.test(text)) return 'prep';
  return 'task';
}
const hasTaskKeyword = (t) => Object.values(CAT_RE).some((re) => re.test(t));

function cleanTitle(s) {
  let t = s.replace(/\s+/g, ' ');
  for (let i = 0; i < 3; i++) {
    t = t
      .replace(/\b(on|by|at|from)\s*(?=$|[,;:|]|\b(?:in|at|on)\b)/gi, '')
      .replace(/([:,;])\s*[,;]+/g, '$1')
      .replace(/\s+([,;:])/g, '$1')
      .replace(/\(\s*\)/g, '')
      .replace(/:\s+(?:in|at)\s+/i, ' — ')
      .replace(/\s+/g, ' ');
  }
  return t
    .replace(/^[\s\-–—:|,;.•·*]+|[\s\-–—:|,;•·*]+$/g, '')
    .replace(/^(on|by|at)\s+/i, '')
    .replace(/\s+(on|by|at)$/i, '')
    .trim();
}
const letters = (s) => (s.match(/[a-z]/gi) || []).length;

function strip(text, ...parts) {
  let t = text;
  for (const p of parts) if (p) t = t.replace(p, ' ');
  return t;
}

let idCounter = 0;
export const newId = () => `t${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Extracts tasks from lines of text.
 * @param {string[]} lines
 * @param {{termStart?: string, today: string, order?: 'MDY'|'DMY', source?: string}} opts
 * @returns {{tasks: object[], usedWeeks: boolean, linesRead: number}}
 */
export function extractTasks(lines, opts) {
  const { termStart, today, order = 'MDY', source = 'PDF' } = opts;
  const ref = termStart || today;
  const ctx = { date: null, weekStart: null, heading: false, lastDate: null, noteCols: null, cols: 0 };
  let lastRow = [];
  let usedWeeks = false;
  const out = [];
  const seen = new Set();

  for (const raw of lines) {
    const line = raw.replace(/ /g, ' ').trim();
    if (!line || letters(line) < 2 && !RE.monthDay.test(line) && !RE.numeric.test(line)) continue;

    // Week marker sets a context week (needs the term start date)
    const wk = RE.week.exec(line);
    if (wk) {
      usedWeeks = true;
      const n = +wk[1];
      if (termStart && n >= 1 && n <= 30) {
        ctx.weekStart = addDays(mondayOf(termStart), (n - 1) * 7);
        ctx.date = ctx.weekStart;
      } else if (!termStart) {
        ctx.weekStart = null; ctx.date = null;
      }
    }

    const found = findDate(line, { ref, order });
    // Year-less dates in a chronological list: a big jump backwards means the list crossed into the next year
    if (found && found.inferred && ctx.lastDate && found.date < addDays(ctx.lastDate, -60)) {
      const [y, mo, d] = found.date.split('-').map(Number);
      found.date = validDate(y + 1, mo, d) || found.date;
    }
    // Prose that merely mentions a date (intro paragraphs, policies) is not a schedule row
    if (found && !/\|/.test(line) && line.length > 90 && found.index > 15) continue;
    const wd = RE.weekday.exec(line);
    let lineDate = null;
    if (found) lineDate = found.date;
    else if (wd && ctx.weekStart) lineDate = addDays(ctx.weekStart, WEEKDAY_INDEX[wd[1].slice(0, 3).toLowerCase()]);

    let rest = strip(line, found && found.match, wk && wk[0], wd && wd[0]);
    const rawCells = rest.split(/\s*\|\s*|\t+/);
    const lineTime = findTime(rest);

    // Table header row: remember which columns hold notes ("Notes", "Location", …)
    const cleaned = rawCells.map((c) => cleanTitle(c));
    if (!found && cleaned.filter((c) => c && HEADER_WORD.test(c)).length >= 2 && cleaned.every((c) => !c || HEADER_WORD.test(c) || NOTE_HEADER.test(c))) {
      ctx.noteCols = new Set(cleaned.map((c, i) => (NOTE_HEADER.test(c) ? i : -1)).filter((i) => i >= 0));
      ctx.cols = cleaned.length;
      continue;
    }

    // A wrapped table row can push its time onto the next line on its own ("9:00 am")
    if (!found && !wk && lineTime && letters(rest.replace(lineTime.match, '')) < 3) {
      for (const t of lastRow) if (!t.time) t.time = lineTime.time;
      continue;
    }

    const cells = [];
    const inTable = ctx.noteCols && rawCells.length === ctx.cols;
    rawCells.forEach((rc, i) => {
      if (inTable && ctx.noteCols.has(i)) { const n = cleanTitle(rc); if (n) cells.push({ title: n, time: '', note: true }); return; }
      const ct = findTime(rc);
      const title = cleanTitle(ct ? rc.replace(ct.match, ' ') : rc);
      if (!title || (letters(title) < 3 && !CAT_RE.reading.test(title)) || HEADER_WORD.test(title) || /^(page \d+|\d+)$/i.test(title)) return;
      cells.push({ title, time: ct ? ct.time : '' });
    });
    const noteCells = cells.filter((c) => c.note);
    for (const c of noteCells) cells.splice(cells.indexOf(c), 1);
    if (cells.length === 1 && !cells[0].time && lineTime) cells[0].time = lineTime.time;

    if (lineDate) {
      lastRow = [];
      if (found) ctx.lastDate = lineDate;
      ctx.date = lineDate;
      ctx.heading = cells.length === 0; // a bare date acts as a heading for the lines under it
    } else if (wk) {
      ctx.heading = !!ctx.date;
    }
    const date = lineDate || ctx.date;
    if (!date || !cells.length) continue;

    // Undated lines inherit a date only under a date/week heading, and only when they describe work
    if (!lineDate && !wk && (!ctx.heading || !hasTaskKeyword(rest) || /%/.test(rest) || rest.length > 120)) continue;

    // In a table row, cells without any keyword are notes for the row's main item, not tasks of their own
    const typed = cells.map((c) => ({ ...c, kw: hasTaskKeyword(c.title) }));
    let items = typed.filter((c) => c.kw);
    if (!items.length) items = [typed[0]];
    const notes = [...typed.filter((c) => !items.includes(c)), ...noteCells].map((c) => c.title).join(' · ');

    items.forEach((cell, n) => {
      const category = categorize(cell.title);
      let title = cell.title;
      if (category === 'reading' && !/\bread/i.test(title)) title = `Read ${title}`;
      title = title.length > 140 ? title.slice(0, 137) + '…' : title;
      const key = `${date}|${title.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      const task = { id: newId(), title, date, time: cell.time || (items.length === 1 && lineTime ? lineTime.time : ''), category, source, done: false, notes: n === 0 ? notes : '', auto: false };
      out.push(task);
      lastRow.push(task);
    });
  }
  out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return { tasks: out, usedWeeks, linesRead: lines.length };
}

/** Adds prep sessions: 7, 3 and 1 days before exams (3 and 1 before quizzes), and a start reminder 3 days before deadlines. */
export function prepSessions(tasks, existing = []) {
  const all = [...existing, ...tasks];
  const extra = [];
  for (const t of tasks) {
    let steps = [];
    const name = t.title.replace(/\s+(is\s+)?due$/i, '');
    if (t.category === 'exam') steps = /\bquiz\b/i.test(t.title) ? [[3, 'Practice for'], [1, 'Final prep for']] : [[7, 'Start preparing for'], [3, 'Practice for'], [1, 'Final prep for']];
    else if (t.category === 'deadline' && !/^(mail|send|pay|submit|order|renew|book|call|email|post|drop off|return|sign)\b/i.test(t.title) && /\b(report|proposal|assignment|essay|paper|homework|draft|project|presentation|thesis|tax(es)?|application|deck|plan)\b/i.test(t.title)) steps = [[3, 'Start working on']];
    for (const [days, label] of steps) {
      const date = addDays(t.date, -days);
      const title = `${label} ${name}`;
      if (all.some((x) => x.date === date && x.title === title)) continue;
      extra.push({ id: newId(), title, date, time: '', category: 'prep', source: t.source, done: false, notes: '', auto: true, parent: t.id });
    }
  }
  return extra;
}

/** Joins pdf.js text items into lines; wide horizontal gaps become " | " so table cells stay apart. */
export function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    const h = Math.abs(it.transform[3]) || it.height || 10;
    let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, h * 0.35));
    if (!row) { row = { y, h, parts: [] }; rows.push(row); }
    row.parts.push({ x, w: it.width || it.str.length * h * 0.5, s: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.parts.sort((a, b) => a.x - b.x);
    let line = '', end = null;
    for (const p of r.parts) {
      if (end === null) line = p.s;
      else {
        const gap = p.x - end;
        line += gap > r.h * 1.6 ? ' | ' : gap > r.h * 0.15 ? ' ' : '';
        line += p.s;
      }
      end = p.x + p.w;
    }
    return line.replace(/\s+/g, ' ').trim();
  }).filter(Boolean);
}
