import { extractTasks, prepSessions, CATEGORIES, ymd, fromYmd, addDays, mondayOf, newId } from './parser.js';
import { DEFAULT_SETTINGS, DEFAULT_OFFSETS, CATEGORY_LABEL, DAY, computeReminders } from './reminders.js';
import * as N from './native.js';

// ---------- state ----------
const S = {
  tasks: [],
  settings: structuredClone(DEFAULT_SETTINGS),
  view: 'today',
  filter: 'open',
  cat: 'all',
  q: '',
  pending: null,   // import being reviewed
  editing: null,   // task id in the edit sheet
  scheduled: 0,
};

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => ymd(new Date());
const dayDiff = (s) => Math.round((fromYmd(s) - fromYmd(todayStr())) / 864e5);
const fmtDate = (s, opts = { weekday: 'short', month: 'short', day: 'numeric' }) => fromYmd(s).toLocaleDateString(undefined, opts);
const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); const d = new Date(); d.setHours(h, m); return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const byDue = (a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'));
const catVar = (c) => `var(--${CATEGORIES.includes(c) ? c : 'task'})`;

function relDay(s) {
  const d = dayDiff(s);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d > 1 && d < 7) return fmtDate(s, { weekday: 'long' });
  return fmtDate(s);
}

// ---------- persistence ----------
async function persist() {
  await N.save('gs.tasks', S.tasks);
  S.scheduled = await N.reschedule(S.tasks, S.settings);
  renderBanner();
}

// ---------- rendering ----------
function render() {
  renderHeader();
  renderBanner();
  if (S.view === 'today') renderToday();
  if (S.view === 'schedule') renderSchedule();
  if (S.view === 'progress') renderProgress();
}

// Category glyphs (24px stroke icons)
const ICONS = {
  deadline: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  exam: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  meeting: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5M16 5.2a3 3 0 0 1 0 5.6M18 15c2 .6 3 2.2 3 5"/>',
  event: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  reading: '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h14"/>',
  prep: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  task: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="m8 12 3 3 5-6"/>',
};
const icon = (c) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[c] || ICONS.task}</svg>`;

// Expressive "wavy" progress ring: the done part ripples, the rest is a calm track
function wavyRing(pct) {
  const cx = 56, cy = 56, R = 44, amp = 2.6, waves = 9;
  const end = -90 + 3.6 * pct;
  let d = '';
  for (let a = -90; a <= end + 0.01; a += 1) {
    const rad = (a * Math.PI) / 180, r = R + amp * Math.sin(waves * rad);
    d += `${d ? 'L' : 'M'}${(cx + r * Math.cos(rad)).toFixed(1)},${(cy + r * Math.sin(rad)).toFixed(1)}`;
  }
  const gap = pct > 0 && pct < 100 ? 10 : 0;
  const c = 2 * Math.PI * R, trackLen = (c * (100 - pct)) / 100 - gap * 2;
  const track = pct >= 100 ? '' : `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-width="7" stroke-linecap="round"
      stroke-dasharray="${Math.max(0, trackLen)} ${c}" transform="rotate(${-90 + 3.6 * pct + (gap / c) * 360} ${cx} ${cy})"/>`;
  return `<svg viewBox="0 0 112 112" width="112" height="112" aria-label="${pct}% complete">${track}
    ${pct > 0 ? `<path d="${d}" fill="none" stroke="var(--primary)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    <text x="56" y="64" text-anchor="middle" font-size="25" font-weight="800" fill="currentColor" letter-spacing="-0.5">${pct}%</text></svg>`;
}

function renderHeader() {
  const now = new Date();
  $('#today-date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const h = now.getHours();
  $('#greeting').textContent = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const total = S.tasks.length;
  const done = S.tasks.filter((t) => t.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  $('#ring').innerHTML = wavyRing(pct);
  const t0 = todayStr();
  const late = S.tasks.filter((t) => !t.done && t.date < t0).length;
  const dueToday = S.tasks.filter((t) => !t.done && t.date === t0).length;
  $('#n-today').textContent = dueToday;
  $('#n-overdue').textContent = late;
  $('#tile-overdue').classList.toggle('hot', late > 0);
  $('.tile.import').classList.toggle('compact', total > 0);
  $('.tile.import h2').textContent = total ? 'Add another PDF' : 'Import a PDF';
  if (!total) {
    $('#hero-title').textContent = 'Upload a PDF to begin';
    $('#hero-sub').textContent = 'Deadlines, meetings, appointments and exams become reminders on your phone.';
  } else {
    $('#hero-title').textContent = `${done} of ${total} done`;
    const next = S.tasks.filter((t) => !t.done).sort(byDue)[0];
    $('#hero-sub').textContent = next
      ? `Next: ${next.title} · ${relDay(next.date)}${next.time ? ' ' + fmtTime(next.time) : ''}`
      : 'All caught up. Nice work.';
  }
  drawTimeline();
}

// Timeline strip: every task is a pill at its date; finished ones are filled in their colour.
function drawTimeline() {
  const svg = $('#timeline');
  const W = svg.clientWidth || 340, H = 78, base = 50, pad = 8;
  const t0 = todayStr();
  const dates = S.tasks.map((t) => t.date).sort();
  let html = '';
  if (!dates.length) {
    for (let x = pad; x < W - pad; x += 13) html += `<rect x="${x}" y="${base - 10 - ((x * 7) % 23)}" width="7" height="${10 + ((x * 7) % 23)}" rx="3.5" fill="currentColor" fill-opacity=".12"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = html;
    return;
  }
  const lo = dates[0] < t0 ? dates[0] : t0, hi = dates[dates.length - 1] > t0 ? dates[dates.length - 1] : t0;
  const span = Math.max(1, dayDiff(hi) - dayDiff(lo));
  const xOf = (d) => pad + ((dayDiff(d) - dayDiff(lo)) / span) * (W - pad * 2);
  const cols = new Map();
  for (const t of [...S.tasks].sort(byDue)) {
    const x = Math.round(xOf(t.date) / 10) * 10;
    const n = cols.get(x) || 0; cols.set(x, n + 1);
    if (n > 2) continue;
    const late = !t.done && t.date < t0;
    html += `<rect x="${x - 4}" y="${base - 13 - n * 14}" width="8" height="12" rx="4" fill="${late ? 'var(--error)' : t.done ? catVar(t.category) : 'currentColor'}" fill-opacity="${t.done || late ? 1 : 0.2}"/>`;
  }
  const m = fromYmd(lo); m.setDate(1); m.setMonth(m.getMonth() + 1);
  let lastX = -99;
  while (ymd(m) <= hi) {
    const x = xOf(ymd(m));
    if (x - lastX > 34) { html += `<text x="${x}" y="${base + 20}" font-size="11.5" font-weight="600" fill="currentColor" fill-opacity=".6">${esc(m.toLocaleDateString(undefined, { month: 'short' }))}</text>`; lastX = x; }
    m.setMonth(m.getMonth() + 1);
  }
  const tx = xOf(t0);
  html += `<rect x="${tx - 1.5}" y="2" width="3" height="${base}" rx="1.5" fill="var(--tertiary)"/>
    <circle cx="${tx}" cy="4" r="4.5" fill="var(--tertiary)"/>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = html;
}

async function renderBanner() {
  const b = $('#banner');
  if (!S.tasks.some((t) => !t.done)) { b.hidden = true; return; }
  const perm = await N.permissionState();
  if (perm === 'granted') { b.hidden = true; return; }
  b.hidden = false;
  b.innerHTML = `Notifications are off, so you won't get reminders.<br><button class="btn primary" id="banner-allow">Turn on reminders</button>`;
  $('#banner-allow').onclick = enableNotifications;
}

function taskRow(t) {
  const d = dayDiff(t.date);
  const late = !t.done && d < 0 ? `<span class="late">${-d} day${d === -1 ? '' : 's'} late</span>` : '';
  return `<li class="task${t.done ? ' done' : ''}" data-id="${esc(t.id)}" style="--c:${catVar(t.category)}">
    <div class="cat" aria-hidden="true">${icon(t.category)}</div>
    <div class="body" data-act="edit"><b>${esc(t.title)}</b>
      <div class="meta"><span class="tag">${esc(CATEGORY_LABEL[t.category] || 'Task')}</span><span>${esc(relDay(t.date))}${t.time ? ' · ' + esc(fmtTime(t.time)) : ''}</span>${late}</div>
    </div>
    <button class="check" data-act="toggle" aria-label="${t.done ? 'Mark not done' : 'Mark done'}"><span></span></button></li>`;
}
const group = (title, list, cls = '', right = '') => list.length
  ? `<div class="group ${cls}"><h3><span>${esc(title)}</span><span class="pill">${esc(right || list.length)}</span></h3><ul class="tasks">${list.map(taskRow).join('')}</ul></div>` : '';

function renderToday() {
  const open = S.tasks.filter((t) => !t.done).sort(byDue);
  const t0 = todayStr();
  const overdue = open.filter((t) => t.date < t0);
  const today = open.filter((t) => t.date === t0);
  const doneToday = S.tasks.filter((t) => t.done && t.date === t0);
  const tomorrow = open.filter((t) => t.date === addDays(t0, 1));
  const week = open.filter((t) => t.date > addDays(t0, 1) && t.date <= addDays(t0, 7));
  let html = group('Overdue', overdue, 'overdue') + group('Today', [...today, ...doneToday]) + group('Tomorrow', tomorrow) + group('Next 7 days', week);
  if (!S.tasks.length) html = `<p class="empty">No tasks yet. Import a PDF above, or tap + to add one yourself.</p>`;
  else if (!html) {
    const next = open[0];
    html = `<p class="empty">Nothing due this week.${next ? `<br>Next up: <b>${esc(next.title)}</b> on ${esc(fmtDate(next.date))}.` : ' Everything is done!'}</p>`;
  }
  $('#today-lists').innerHTML = html;
}

function renderSchedule() {
  $('#seg').innerHTML = [['open', 'Open'], ['done', 'Done'], ['all', 'All']].map(([k, l]) => `<button class="${S.filter === k ? 'on' : ''}" data-filter="${k}" aria-pressed="${S.filter === k}">${l}</button>`).join('');
  $('#filters').innerHTML = `<button class="chip${S.cat === 'all' ? ' on' : ''}" data-cat="all">All types</button>`
    + CATEGORIES.map((c) => `<button class="chip${S.cat === c ? ' on' : ''}" data-cat="${c}" style="--c:${catVar(c)}">${icon(c)}${CATEGORY_LABEL[c]}</button>`).join('');
  const q = S.q.trim().toLowerCase();
  const list = S.tasks
    .filter((t) => S.filter === 'all' || (S.filter === 'done' ? t.done : !t.done))
    .filter((t) => S.cat === 'all' || t.category === S.cat)
    .filter((t) => !q || t.title.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q) || (t.source || '').toLowerCase().includes(q))
    .sort(byDue);
  if (!list.length) { $('#schedule-list').innerHTML = `<p class="empty">${S.tasks.length ? 'No tasks match.' : 'No tasks yet.'}</p>`; return; }
  const weeks = new Map();
  for (const t of list) { const w = mondayOf(t.date); if (!weeks.has(w)) weeks.set(w, []); weeks.get(w).push(t); }
  const thisWeek = mondayOf(todayStr());
  $('#schedule-list').innerHTML = [...weeks].map(([w, ts]) => {
    const all = S.tasks.filter((t) => mondayOf(t.date) === w);
    const label = w === thisWeek ? 'This week' : w === addDays(thisWeek, 7) ? 'Next week' : `Week of ${fmtDate(w, { month: 'short', day: 'numeric' })}`;
    return group(label, ts, '', `${all.filter((t) => t.done).length}/${all.length} done`);
  }).join('');
}

function bar(label, done, total, color) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<div class="barrow" style="--c:${color}"><div class="lbl"><span>${esc(label)}</span><span>${done}/${total} · ${pct}%</span></div><div class="track${pct >= 100 ? ' full' : ''}">${pct > 0 ? `<i style="width:${pct >= 100 ? '100%' : `calc(${pct}% - 4px)`}"></i>` : ''}</div></div>`;
}

function renderProgress() {
  const T = S.tasks;
  if (!T.length) { $('#progress-body').innerHTML = `<p class="empty">Progress shows up here once you have tasks.</p>`; return; }
  const done = T.filter((t) => t.done).length;
  const overdue = T.filter((t) => !t.done && dayDiff(t.date) < 0).length;
  let html = `<div class="stats"><div class="stat"><b>${done}</b><span>done</span></div><div class="stat"><b>${T.length - done}</b><span>to go</span></div><div class="stat${overdue ? ' hot' : ''}"><b>${overdue}</b><span>overdue</span></div></div>`;

  // Weekly completion across the term (up to 16 weeks, kept around the current week)
  const w0 = mondayOf(todayStr());
  const tw = T.map((t) => mondayOf(t.date)).sort();
  const first = tw[0] < w0 ? tw[0] : w0, last = tw[tw.length - 1] > w0 ? tw[tw.length - 1] : w0;
  let weeks = [];
  for (let w = first; w <= last; w = addDays(w, 7)) weeks.push(w);
  if (weeks.length > 16) { const i = Math.max(0, Math.min(weeks.indexOf(w0) - 4, weeks.length - 16)); weeks = weeks.slice(i, i + 16); }
  const counts = weeks.map((w) => { const ts = T.filter((t) => mondayOf(t.date) === w); return [ts.filter((t) => t.done).length, ts.length]; });
  const max = Math.max(1, ...counts.map((c) => c[1]));
  html += `<div class="card"><h2 class="sec">Week by week</h2><div class="weeks" aria-label="Tasks done per week">${counts.map(([d, n], i) =>
    `<div class="${weeks[i] === w0 ? 'now' : ''}" style="height:${Math.max(4, (n / max) * 100)}%" title="${d}/${n}"><i style="height:${n ? (d / n) * 100 : 0}%"></i></div>`).join('')}</div>
    <div class="wlabels">${weeks.map((w, i) => `<span>${w === w0 ? 'Now' : weeks.length > 9 && (i % 2 || Math.abs(weeks.indexOf(w0) - i) === 1) ? '' : esc(fmtDate(w, { month: 'numeric', day: 'numeric' }))}</span>`).join('')}</div></div>`;

  html += `<div class="card"><h2 class="sec">By type</h2><div class="bars">${CATEGORIES.map((c) => { const ts = T.filter((t) => t.category === c); return ts.length ? bar(CATEGORY_LABEL[c], ts.filter((t) => t.done).length, ts.length, catVar(c)) : ''; }).join('')}</div></div>`;

  const sources = [...new Set(T.map((t) => t.source || 'Added by hand'))];
  html += `<div class="card"><h2 class="sec">By document</h2><div class="bars">${sources.map((s) => {
    const ts = T.filter((t) => (t.source || 'Added by hand') === s);
    return bar(s, ts.filter((t) => t.done).length, ts.length, 'var(--primary)') + `<div><button class="link" data-remove-source="${esc(s)}">Remove tasks from ${esc(s)}</button></div>`;
  }).join('')}</div></div>`;
  $('#progress-body').innerHTML = html;
}

// ---------- toast with undo ----------
let toastTimer;
function toast(msg, undo) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button id="toast-undo">Undo</button>' : ''}`;
  el.hidden = false;
  if (undo) $('#toast-undo').onclick = () => { undo(); el.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 4000);
}
const snapshot = () => JSON.stringify(S.tasks);
const restore = (snap) => async () => { S.tasks = JSON.parse(snap); render(); await persist(); };

// ---------- task actions ----------
async function toggle(id) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t) return;
  const snap = snapshot();
  t.done = !t.done;
  t.doneAt = t.done ? new Date().toISOString() : null;
  if (t.done) delete t.snoozeUntil;
  render();
  toast(t.done ? 'Marked done' : 'Marked not done', restore(snap));
  await persist();
}

function flash(id) {
  requestAnimationFrame(() => {
    const el = document.querySelector(`.task[data-id="${CSS.escape(id)}"]`);
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); }
  });
}

function openTask(id) {
  const f = $('#form-task');
  const t = id ? S.tasks.find((x) => x.id === id) : null;
  S.editing = t ? t.id : null;
  $('#task-title-h').textContent = t ? 'Edit task' : 'New task';
  f.title.value = t?.title || '';
  f.date.value = t?.date || todayStr();
  f.time.value = t?.time || '';
  f.category.innerHTML = CATEGORIES.map((c) => `<option value="${c}">${CATEGORY_LABEL[c]}</option>`).join('');
  f.category.value = t?.category || 'task';
  f.notes.value = t?.notes || '';
  $('#task-delete').hidden = !t;
  $('#dlg-task').showModal();
}

async function saveTask() {
  const f = $('#form-task');
  const data = { title: f.title.value.trim(), date: f.date.value, time: f.time.value, category: f.category.value, notes: f.notes.value.trim() };
  if (!data.title || !data.date) return;
  const t = S.tasks.find((x) => x.id === S.editing);
  if (t) { Object.assign(t, data); delete t.snoozeUntil; }
  else S.tasks.push({ id: newId(), ...data, source: 'Added by hand', done: false, auto: false });
  render();
  toast(t ? 'Task updated' : 'Task added');
  if (!t) await maybeAskPermission();
  await persist();
}

async function confirmBox(text, yes = 'Delete') {
  const d = $('#dlg-confirm');
  $('#confirm-text').textContent = text;
  $('#confirm-yes').textContent = yes;
  d.showModal();
  return new Promise((res) => d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true }));
}

// ---------- import ----------
function status(html) { const s = $('#import-status'); s.hidden = !html; s.innerHTML = html || ''; }

async function importFile(file) {
  if (!file) return;
  status(`Reading ${esc(file.name)}…<div class="meter"><i id="meter"></i></div>`);
  try {
    const { pdfToLines } = await import('./pdf.js');
    const { lines } = await pdfToLines(file, (p, n) => { const m = $('#meter'); if (m) m.style.width = `${(p / n) * 100}%`; });
    const letters = lines.join(' ').replace(/[^a-z]/gi, '').length;
    if (letters < 30) { status(`<b>No text found in ${esc(file.name)}.</b> It may be a scanned image. Try a PDF exported from Word/Google Docs, or add tasks with +.`); return; }
    status('');
    openReview(lines, file.name);
  } catch (e) {
    console.error(e);
    status(`<b>Couldn't read that PDF.</b> ${esc(e.message || e)}`);
  } finally { $('#file').value = ''; }
}

function sampleLines() {
  // A mixed work / study / life plan dated from next Monday, so the sample always lands in the future
  const mon = addDays(mondayOf(todayStr()), 7);
  const d = (n) => fmtDate(addDays(mon, n), { month: 'short', day: 'numeric' });
  return [
    'Spring plan', 'Date | Item | Notes',
    `${d(0)} | Team kickoff meeting 10:00 am | Room 4B`,
    `${d(1)} | Read onboarding handbook pp. 1-30`,
    `${d(2)} | Dentist appointment 3:30 pm`,
    `${d(4)} | Budget proposal due 5:00 pm`,
    `${d(7)} | Client review call 2:00 pm`,
    `${d(9)} | Renew car registration`,
    `${d(13)} | Flight to Denver 7:15 am`,
    `${d(18)} | Certification exam 9:00 am`,
    `${d(22)} | Quarterly report due`,
    `${d(29)} | Product launch event`,
    `${d(36)} | Pay credit card bill`,
    `${d(43)} | Workshop: presentation skills`,
  ];
}

function openReview(lines, source) {
  const r = extractTasks(lines, { termStart: S.settings.termStart, today: todayStr(), order: S.settings.order, source });
  S.pending = { lines, source, usedWeeks: r.usedWeeks, tasks: r.tasks.map((t) => ({ ...t, keep: true })) };
  $('#review-week').hidden = !r.usedWeeks;
  $('#review-term').value = S.settings.termStart || '';
  $('#review-study').checked = S.settings.prepSessions;
  $('#review-past-box').checked = true;
  renderReview();
  $('#dlg-review').showModal();
}

function renderReview() {
  const P = S.pending;
  $('#review-title').textContent = P.tasks.length ? `Found ${P.tasks.length} task${P.tasks.length > 1 ? 's' : ''}` : 'No dated tasks found';
  const opts = CATEGORIES.map((c) => `<option value="${c}">${CATEGORY_LABEL[c]}</option>`).join('');
  $('#review-list').innerHTML = P.tasks.length ? P.tasks.map((t, i) => `<li data-i="${i}" class="${t.keep ? '' : 'off'}" style="--c:${catVar(t.category)}">
      <input type="checkbox" data-k="keep" ${t.keep ? 'checked' : ''} aria-label="Include" />
      <div class="f"><input data-k="title" value="${esc(t.title)}" aria-label="Title" />
        <div class="g"><input type="date" data-k="date" value="${esc(t.date)}" aria-label="Date" /><input type="time" data-k="time" value="${esc(t.time)}" aria-label="Time" />
        <select data-k="category" aria-label="Type">${opts.replace(`value="${t.category}"`, `value="${t.category}" selected`)}</select></div></div></li>`).join('')
    : `<li style="display:block;border-left-width:1px"><p class="empty">${P.usedWeeks ? 'Set the week 1 start date above and the weekly schedule will fill in.' : `No dates were found in ${esc(P.source)}. Check that it has dates like "Jan 15" or "1/15", or add tasks with +.`}</p></li>`;
  updateReviewCount();
}
function updateReviewCount() {
  const n = S.pending.tasks.filter((t) => t.keep).length;
  const past = S.pending.tasks.filter((t) => t.keep && t.date < todayStr()).length;
  $('#review-past').hidden = !past;
  $('#review-past-text').textContent = `Mark the ${past} task${past > 1 ? 's' : ''} dated before today as done`;
  $('#review-count').textContent = `${n} selected`;
  $('#review-add').textContent = n ? `Add ${n} task${n > 1 ? 's' : ''}` : 'Add tasks';
  $('#review-add').disabled = !n;
}

async function commitReview() {
  const P = S.pending;
  const chosen = P.tasks.filter((t) => t.keep && t.title.trim() && t.date).map(({ keep, ...t }) => ({ ...t, title: t.title.trim() }));
  const have = new Set(S.tasks.map((t) => `${t.date}|${t.title.toLowerCase()}`));
  const fresh = chosen.filter((t) => !have.has(`${t.date}|${t.title.toLowerCase()}`));
  if ($('#review-past-box').checked) for (const t of fresh) if (t.date < todayStr()) { t.done = true; t.doneAt = new Date().toISOString(); }
  const extra = ($('#review-study').checked ? prepSessions(fresh, S.tasks) : []).map((t) => (t.date < todayStr() ? { ...t, done: true } : t));
  const snap = snapshot();
  S.tasks.push(...fresh, ...extra);
  S.pending = null;
  setView('today');
  await maybeAskPermission();
  await persist();
  const skipped = chosen.length - fresh.length;
  toast(`Added ${fresh.length + extra.length} tasks${skipped ? ` (${skipped} already there)` : ''}${S.scheduled ? ` · ${S.scheduled} reminders set` : ''}`, restore(snap));
}

// ---------- notifications ----------
async function maybeAskPermission() {
  if ((await N.permissionState()) === 'prompt' || (await N.permissionState()) === 'prompt-with-rationale') await N.requestPermission();
}
async function enableNotifications() {
  const ok = await N.requestPermission();
  if (!ok) toast(N.isNative ? 'Allow notifications for this app in your phone settings' : 'Notifications are blocked in this browser');
  await persist();
  if (ok) toast(`Reminders on · ${S.scheduled} scheduled`);
  if ($('#dlg-settings').open) fillSettings();
}

// ---------- settings ----------
const offsetText = (mins) => mins.map((m) => (m === 0 ? 'at time' : m % DAY === 0 ? `${m / DAY}d` : m % 60 === 0 ? `${m / 60}h` : `${m}m`)).join(', ');
function parseOffsets(s) {
  return [...new Set(s.split(/[,\s]+/).filter(Boolean).map((p) => {
    if (/^at|^0$/i.test(p)) return 0;
    const m = /^(\d+(?:\.\d+)?)\s*(d|h|m)?/i.exec(p); if (!m) return null;
    const n = parseFloat(m[1]); const u = (m[2] || 'm').toLowerCase();
    return Math.round(u === 'd' ? n * DAY : u === 'h' ? n * 60 : n);
  }).filter((x) => x !== null && x >= 0 && x <= 60 * DAY))].sort((a, b) => b - a);
}

async function fillSettings() {
  const f = $('#form-settings'), st = S.settings;
  for (const k of ['termStart', 'order', 'defaultTime', 'deadlineTime', 'digestTime']) f[k].value = st[k] || '';
  for (const k of ['prepSessions', 'digest', 'quietHours']) f[k].checked = !!st[k];
  const offs = { ...DEFAULT_OFFSETS, ...st.offsets };
  $('#offsets').innerHTML = `<p class="note">Before each task, e.g. "2d, 1d, 3h". Use "at time" for a reminder when it's due.</p><div class="offs">${CATEGORIES.map((c) =>
    `<b style="--c:${catVar(c)}">${CATEGORY_LABEL[c]}</b><input name="off-${c}" value="${esc(offsetText(offs[c]))}" aria-label="${CATEGORY_LABEL[c]} reminders" />`).join('')}</div>`;
  const perm = await N.permissionState();
  $('#perm-line').textContent = perm === 'granted'
    ? `Notifications are on. ${S.scheduled} upcoming reminder${S.scheduled === 1 ? ' is' : 's are'} scheduled on this ${N.isNative ? 'phone' : 'browser'}.`
    : 'Notifications are off. Turn them on to get reminders even when the app is closed.';
  $('#btn-perm').hidden = perm === 'granted';
  $('#exact-row').hidden = (await N.exactAlarmState()) === 'granted';
}

async function saveSettings() {
  const f = $('#form-settings'), st = S.settings;
  for (const k of ['termStart', 'order', 'defaultTime', 'deadlineTime', 'digestTime']) st[k] = f[k].value;
  for (const k of ['prepSessions', 'digest', 'quietHours']) st[k] = f[k].checked;
  st.offsets = Object.fromEntries(CATEGORIES.map((c) => [c, parseOffsets(f[`off-${c}`].value)]));
  await N.save('gs.settings', st);
  await persist();
  render();
  toast('Settings saved');
}

// ---------- navigation ----------
function setView(v) {
  S.view = v;
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.view === v);
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== `view-${v}`;
  window.scrollTo({ top: 0 });
  render();
}

// ---------- events ----------
{
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (b) setView(b.dataset.view); });
  document.querySelector('main').addEventListener('click', async (e) => {
    const row = e.target.closest('.task');
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (row && act === 'toggle') return toggle(row.dataset.id);
    if (row && act === 'edit') return openTask(row.dataset.id);
    const f = e.target.closest('[data-filter]'); if (f) { S.filter = f.dataset.filter; return renderSchedule(); }
    const c = e.target.closest('[data-cat]'); if (c) { S.cat = c.dataset.cat; return renderSchedule(); }
    const rs = e.target.closest('[data-remove-source]');
    if (rs) {
      const src = rs.dataset.removeSource;
      const n = S.tasks.filter((t) => (t.source || 'Added by hand') === src).length;
      if (await confirmBox(`Remove all ${n} tasks from ${src}?`)) {
        const snap = snapshot();
        S.tasks = S.tasks.filter((t) => (t.source || 'Added by hand') !== src);
        render(); toast(`Removed ${n} tasks`, restore(snap)); await persist();
      }
    }
  });
  const jump = (sel) => { const el = document.querySelector(sel); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  for (const [id, sel] of [['#tile-today', '#today-lists .group:not(.overdue)'], ['#tile-overdue', '#today-lists .group.overdue']]) {
    $(id).addEventListener('click', () => jump(sel));
    $(id).addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), jump(sel)));
  }
  $('#search').addEventListener('input', (e) => { S.q = e.target.value; renderSchedule(); });
  $('#file').addEventListener('change', (e) => importFile(e.target.files[0]));
  $('#btn-sample').addEventListener('click', () => openReview(sampleLines(), 'Sample plan'));
  $('#btn-add').addEventListener('click', () => openTask(null));
  $('#btn-settings').addEventListener('click', async () => { await fillSettings(); $('#dlg-settings').showModal(); });

  // Review sheet
  $('#review-list').addEventListener('input', (e) => {
    const li = e.target.closest('li[data-i]'); if (!li) return;
    const t = S.pending.tasks[+li.dataset.i], k = e.target.dataset.k;
    if (k === 'keep') { t.keep = e.target.checked; li.classList.toggle('off', !t.keep); updateReviewCount(); }
    else if (k) { t[k] = e.target.value; if (k === 'category') li.style.setProperty('--c', catVar(t.category)); }
  });
  $('#review-all').onclick = () => { S.pending.tasks.forEach((t) => (t.keep = true)); renderReview(); };
  $('#review-none').onclick = () => { S.pending.tasks.forEach((t) => (t.keep = false)); renderReview(); };
  $('#review-term').addEventListener('change', async (e) => {
    S.settings.termStart = e.target.value;
    await N.save('gs.settings', S.settings);
    const P = S.pending;
    const r = extractTasks(P.lines, { termStart: S.settings.termStart, today: todayStr(), order: S.settings.order, source: P.source });
    P.tasks = r.tasks.map((t) => ({ ...t, keep: true }));
    renderReview();
  });
  $('#dlg-review').addEventListener('close', () => { if ($('#dlg-review').returnValue === 'add' && S.pending) commitReview(); else S.pending = null; });

  // Task sheet
  $('#dlg-task').addEventListener('close', () => { if ($('#dlg-task').returnValue === 'save') saveTask(); });
  $('#task-delete').addEventListener('click', async () => {
    const id = S.editing; $('#dlg-task').close('cancel');
    const t = S.tasks.find((x) => x.id === id); if (!t) return;
    const snap = snapshot();
    S.tasks = S.tasks.filter((x) => x.id !== id && x.parent !== id);
    render(); toast('Task deleted', restore(snap)); await persist();
  });

  // Settings sheet
  $('#dlg-settings').addEventListener('close', () => { if ($('#dlg-settings').returnValue === 'save') saveSettings(); });
  $('#btn-perm').onclick = enableNotifications;
  $('#btn-test').onclick = async () => toast((await N.testNotification()) ? 'Test reminder arrives in 5 seconds' : 'Notifications are blocked');
  $('#btn-exact').onclick = () => N.openExactAlarmSetting();
  $('#btn-clear').onclick = async () => {
    $('#dlg-settings').close('cancel');
    if (await confirmBox(`Delete all ${S.tasks.length} tasks? This can't be undone after you leave this screen.`, 'Delete all')) {
      const snap = snapshot(); S.tasks = []; render(); toast('All tasks deleted', restore(snap)); await persist();
    }
  };

  for (const btn of document.querySelectorAll('dialog button[value="cancel"]')) btn.formNoValidate = true;
  new ResizeObserver(() => drawTimeline()).observe($('#timeline'));
}

// ---------- start ----------
(async () => {
  S.tasks = await N.load('gs.tasks', []);
  S.settings = { ...structuredClone(DEFAULT_SETTINGS), ...(await N.load('gs.settings', {})) };
  render();
  await N.setupNotifications({
    onDone: async (id) => { const t = S.tasks.find((x) => x.id === id); if (t && !t.done) { t.done = true; t.doneAt = new Date().toISOString(); render(); await persist(); } },
    onSnooze: async (id) => { const t = S.tasks.find((x) => x.id === id); if (t) { t.snoozeUntil = new Date(Date.now() + 3600e3).toISOString(); await persist(); } },
    onOpen: (id) => { if (!id) return setView('today'); S.filter = 'all'; S.cat = 'all'; S.q = ''; $('#search').value = ''; setView('schedule'); flash(id); },
  });
  S.scheduled = await N.reschedule(S.tasks, S.settings);
  N.onResume(async () => { render(); S.scheduled = await N.reschedule(S.tasks, S.settings); });
})();

// Exposed for quick checks in dev tools
window.__gs = { S, computeReminders };
