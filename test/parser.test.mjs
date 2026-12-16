import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTasks, prepSessions, findDate, categorize } from '../src/parser.js';

test('month names, year inference across new year', () => {
  assert.equal(findDate('Exam on Jan 5', { ref: '2026-12-13' }).date, '2027-01-05');
  assert.equal(findDate('Due Dec 20', { ref: '2026-12-13' }).date, '2026-12-20');
  assert.equal(findDate('3 March 2027', { ref: '2026-12-13' }).date, '2027-03-03');
  assert.equal(findDate('2027-02-14', { ref: '2026-12-13' }).date, '2027-02-14');
});
test('numeric dates respect MDY / DMY', () => {
  assert.equal(findDate('PS1 due 2/3', { ref: '2027-01-10' }).date, '2027-02-03');
  assert.equal(findDate('PS1 due 2/3', { ref: '2027-01-10', order: 'DMY' }).date, '2027-03-02');
});
test('categories', () => {
  assert.equal(categorize('Midterm Exam'), 'exam');
  assert.equal(categorize('Budget proposal due'), 'deadline');
  assert.equal(categorize('Pay credit card bill'), 'deadline');
  assert.equal(categorize('Renew car registration'), 'deadline');
  assert.equal(categorize('Client review call'), 'meeting');
  assert.equal(categorize('Weekly team sync'), 'meeting');
  assert.equal(categorize('Dentist appointment'), 'event');
  assert.equal(categorize('Flight to Denver'), 'event');
  assert.equal(categorize('Ch. 4'), 'reading');
  assert.equal(categorize('Exam review'), 'prep');
  assert.equal(categorize('Clean the garage'), 'task');
});
test('week-based schedule needs term start and uses weekdays', () => {
  const lines = ['Week 1', 'Tue Kickoff meeting', 'Thu Read Ch. 1', 'Week 2 | Workshop: user research', 'Fri Draft report due 5 pm'];
  const none = extractTasks(lines, { today: '2026-12-13' });
  assert.equal(none.usedWeeks, true);
  assert.equal(none.tasks.length, 0);
  const r = extractTasks(lines, { today: '2026-12-13', termStart: '2027-01-11' });
  const by = Object.fromEntries(r.tasks.map((t) => [t.title, t]));
  assert.equal(by['Kickoff meeting'].date, '2027-01-12');
  assert.equal(by['Read Ch. 1'].date, '2027-01-14');
  assert.equal(by['Workshop: user research'].date, '2027-01-18');
  assert.equal(by['Draft report due'].date, '2027-01-22');
  assert.equal(by['Draft report due'].time, '17:00');
});
test('date heading lines carry to the work listed under them', () => {
  const r = extractTasks(['February 9', 'Read chapter 6', 'Some general remark about the plan', 'Call with supplier'], { today: '2026-12-13' });
  assert.deepEqual(r.tasks.map((t) => [t.date, t.category]), [['2027-02-09', 'reading'], ['2027-02-09', 'meeting']]);
});
test('prep sessions before exams and deadlines', () => {
  const r = extractTasks(['Mar 10 | Certification exam', 'Mar 20 | Quiz 3', 'Mar 25 | Tax return due'], { today: '2026-12-13' });
  const s = prepSessions(r.tasks);
  assert.deepEqual(s.map((t) => t.date), ['2027-03-03', '2027-03-07', '2027-03-09', '2027-03-17', '2027-03-19', '2027-03-22']);
  assert.equal(s[5].title, 'Start working on Tax return');
});

test('notes column, wrapped times and year rollover in a dated table', () => {
  const lines = [
    'Baby schedule for a baby born December 1, 2026, written as a long intro paragraph that mentions a date.',
    'Date | Item | Notes',
    'Dec 16 | Pediatrician appointment: 2-week checkup 10:00 am | Bring feeding log',
    'Dec 29 | Lactation consultant call | Video call',
    'Feb 2 | Pediatrician appointment: 2-month checkup and vaccines',
    '9:00 am',
    'Dec 1 | First birthday party 3:00 pm | Book the venue by Oct 15',
  ];
  const r = extractTasks(lines, { today: '2026-12-15' });
  assert.deepEqual(r.tasks.map((t) => [t.date, t.time, t.title, t.notes]), [
    ['2026-12-16', '10:00', 'Pediatrician appointment: 2-week checkup', 'Bring feeding log'],
    ['2026-12-29', '', 'Lactation consultant call', 'Video call'],
    ['2027-02-02', '09:00', 'Pediatrician appointment: 2-month checkup and vaccines', ''],
    ['2027-12-01', '15:00', 'First birthday party', 'Book the venue by Oct 15'],
  ]);
});
