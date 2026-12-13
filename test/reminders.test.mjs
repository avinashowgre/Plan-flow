import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReminders, DEFAULT_SETTINGS } from '../src/reminders.js';

const now = new Date(2027, 0, 10, 12, 0); // Sun Jan 10 2027, noon
const S = { ...DEFAULT_SETTINGS, digest: false };
const task = (o) => ({ id: o.id || 'x', title: 'T', date: '2027-01-20', time: '', category: 'exam', done: false, ...o });

test('exam gets 7d, 2d, 1d and 2h reminders', () => {
  const r = computeReminders([task({ time: '10:00' })], S, now);
  assert.deepEqual(r.map((n) => n.at.toString()), [
    new Date(2027, 0, 13, 10, 0), new Date(2027, 0, 18, 10, 0), new Date(2027, 0, 19, 10, 0), new Date(2027, 0, 20, 8, 0),
  ].map(String));
});
test('past reminders and done tasks are skipped', () => {
  assert.equal(computeReminders([task({ date: '2027-01-11', time: '10:00' })], S, now).length, 1); // only the 2h-before one is still ahead
  assert.equal(computeReminders([task({ done: true })], S, now).length, 0);
});
test('quiet hours pull a 23:59 deadline reminder to 21:00', () => {
  const r = computeReminders([task({ category: 'deadline', time: '23:59', date: '2027-01-15' })], S, now);
  assert.ok(r.every((n) => n.at.getHours() < 22 && n.at.getHours() >= 7));
  const off = computeReminders([task({ category: 'deadline', time: '23:59', date: '2027-01-15' })], { ...S, quietHours: false }, now);
  assert.equal(off[0].at.getHours(), 23);
});
test('ids are stable and unique per offset', () => {
  const a = computeReminders([task({})], S, now).map((n) => n.id);
  const b = computeReminders([task({})], S, now).map((n) => n.id);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
});
test('morning digest lists the day and the cap holds', () => {
  const many = Array.from({ length: 50 }, (_, i) => task({ id: 't' + i, category: 'event', date: '2027-01-12' }));
  const r = computeReminders(many, { ...S, digest: true }, now, 60);
  assert.equal(r.length, 60);
  assert.ok(computeReminders(many, { ...S, digest: true }, now).some((n) => /50 tasks today/.test(n.title)));
});
