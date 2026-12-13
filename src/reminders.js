// Works out which phone notifications to schedule. Pure: no Capacitor imports here.
import { fromYmd, ymd, pad } from './parser.js';

export const DAY = 1440;
export const DEFAULT_OFFSETS = {
  deadline: [2 * DAY, DAY, 180],
  exam: [7 * DAY, 2 * DAY, DAY, 120],
  meeting: [30],
  event: [DAY, 60],
  reading: [0],
  prep: [0],
  task: [0],
};
export const CATEGORY_LABEL = { deadline: 'Deadline', exam: 'Exam / test', meeting: 'Meeting / class', event: 'Appointment / event', reading: 'Reading', prep: 'Prep session', task: 'Task' };

export const DEFAULT_SETTINGS = {
  termStart: '',
  order: 'MDY',
  defaultTime: '09:00',
  deadlineTime: '23:59',
  prepSessions: true,
  digest: true,
  digestTime: '07:30',
  quietHours: true,
  offsets: DEFAULT_OFFSETS,
};

export function dueDate(task, settings) {
  const time = task.time || (task.category === 'deadline' ? settings.deadlineTime : settings.defaultTime) || '09:00';
  const [h, m] = time.split(':').map(Number);
  const d = fromYmd(task.date);
  d.setHours(h, m, 0, 0);
  return d;
}

export function offsetLabel(min) {
  if (min === 0) return 'Now';
  if (min % DAY === 0) return min === DAY ? 'Tomorrow' : `In ${min / DAY} days`;
  if (min % 60 === 0) return min === 60 ? 'In 1 hour' : `In ${min / 60} hours`;
  return `In ${min} min`;
}

// Stable 31-bit id so the same reminder keeps the same notification id
export function hashId(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 2147483000 + 1;
}

function applyQuiet(d, due) {
  const h = d.getHours();
  if (h >= 22) { const x = new Date(d); x.setHours(21, 0, 0, 0); return x; }
  if (h < 7) { const x = new Date(d); x.setDate(x.getDate() - 1); x.setHours(21, 0, 0, 0); return x < due ? x : d; }
  return d;
}

const fmtTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * @returns {Array<{id:number, at:Date, title:string, body:string, taskId?:string}>} sorted, capped
 */
export function computeReminders(tasks, settings, now = new Date(), cap = 60) {
  const offsets = { ...DEFAULT_OFFSETS, ...(settings.offsets || {}) };
  const out = [];
  for (const t of tasks) {
    if (t.done) continue;
    const due = dueDate(t, settings);
    const seenAt = new Set();
    for (const off of offsets[t.category] || [0]) {
      let at = new Date(due.getTime() - off * 60000);
      if (settings.quietHours) at = applyQuiet(at, due);
      if (at <= now || seenAt.has(+at)) continue;
      seenAt.add(+at);
      const when = off === 0 ? `Today at ${fmtTime(due)}` : off >= DAY ? `${offsetLabel(off)} · ${due.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}` : `${offsetLabel(off)} · ${fmtTime(due)}`;
      out.push({ id: hashId(`${t.id}:${off}`), at, title: t.title, body: `${CATEGORY_LABEL[t.category] || 'Task'} · ${when}`, taskId: t.id });
    }
    if (t.snoozeUntil) {
      const at = new Date(t.snoozeUntil);
      if (at > now) out.push({ id: hashId(`${t.id}:snooze`), at, title: t.title, body: `Snoozed reminder · ${CATEGORY_LABEL[t.category] || 'Task'}`, taskId: t.id });
    }
  }

  if (settings.digest) {
    const [h, m] = (settings.digestTime || '07:30').split(':').map(Number);
    for (let i = 0; i < 14; i++) {
      const day = new Date(now); day.setDate(day.getDate() + i); day.setHours(h, m, 0, 0);
      if (day <= now) continue;
      const key = ymd(day);
      const open = tasks.filter((t) => !t.done && t.date === key);
      if (!open.length) continue;
      out.push({
        id: hashId(`digest:${key}`), at: day,
        title: `${open.length} task${open.length > 1 ? 's' : ''} today`,
        body: open.slice(0, 4).map((t) => t.title).join(' • ') + (open.length > 4 ? ` +${open.length - 4} more` : ''),
      });
    }
  }

  out.sort((a, b) => a.at - b.at);
  return out.slice(0, cap);
}
