// Native bridges: storage, local notifications, app lifecycle. Each also works in a desktop browser for development.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { computeReminders } from './reminders.js';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform(); // 'android' | 'ios' | 'web'

// ---------- storage ----------
export async function load(key, fallback) {
  try {
    const { value } = await Preferences.get({ key });
    return value ? JSON.parse(value) : fallback;
  } catch { return fallback; }
}
export async function save(key, value) {
  try { await Preferences.set({ key, value: JSON.stringify(value) }); } catch (e) { console.warn('save failed', e); }
}

// ---------- notifications ----------
let ready = false;
export async function setupNotifications({ onDone, onSnooze, onOpen }) {
  if (ready) return;
  ready = true;
  try {
    if (platform === 'android') {
      await LocalNotifications.createChannel({ id: 'reminders', name: 'Task reminders', description: 'Deadlines, meetings and events', importance: 5, visibility: 1, vibration: true, lights: true });
    }
    await LocalNotifications.registerActionTypes({
      types: [{ id: 'TASK', actions: [{ id: 'done', title: 'Mark done' }, { id: 'snooze', title: 'Snooze 1 hour' }] }],
    });
    await LocalNotifications.addListener('localNotificationActionPerformed', ({ actionId, notification }) => {
      const taskId = notification?.extra?.taskId;
      if (!taskId) return onOpen?.(null);
      if (actionId === 'done') onDone?.(taskId);
      else if (actionId === 'snooze') onSnooze?.(taskId);
      else onOpen?.(taskId);
    });
  } catch (e) { console.warn('notification setup', e); }
}

export async function permissionState() {
  try { return (await LocalNotifications.checkPermissions()).display; } catch { return 'denied'; }
}
export async function requestPermission() {
  try {
    let { display } = await LocalNotifications.checkPermissions();
    if (display !== 'granted') ({ display } = await LocalNotifications.requestPermissions());
    return display === 'granted';
  } catch { return false; }
}

// Android 12+: exact alarms make reminders fire on the minute instead of "roughly then"
export async function exactAlarmState() {
  if (platform !== 'android' || !LocalNotifications.checkExactNotificationSetting) return 'granted';
  try { return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm; } catch { return 'granted'; }
}
export async function openExactAlarmSetting() {
  try { await LocalNotifications.changeExactNotificationSetting(); } catch (e) { console.warn(e); }
}

/** Cancels everything pending and schedules the nearest reminders again. Returns the count scheduled. */
let queue = Promise.resolve();
export function reschedule(tasks, settings) {
  // Serialize: overlapping cancel/schedule calls could otherwise interleave
  const run = queue.then(() => doReschedule(tasks, settings));
  queue = run.catch(() => 0);
  return run;
}
async function doReschedule(tasks, settings) {
  if ((await permissionState()) !== 'granted') return 0;
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    const list = computeReminders(tasks, settings, new Date(), platform === 'ios' ? 60 : 200);
    if (!list.length) return 0;
    await LocalNotifications.schedule({
      notifications: list.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        schedule: { at: n.at, allowWhileIdle: true },
        channelId: 'reminders',
        actionTypeId: n.taskId ? 'TASK' : undefined,
        extra: n.taskId ? { taskId: n.taskId } : {},
      })),
    });
    return list.length;
  } catch (e) {
    console.warn('schedule failed', e);
    return 0;
  }
}

export async function testNotification() {
  if (!(await requestPermission())) return false;
  await LocalNotifications.schedule({
    notifications: [{ id: 999001, title: 'Reminders are on', body: 'This is how your reminders will look.', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true }, channelId: 'reminders' }],
  });
  return true;
}

export function onResume(fn) {
  if (isNative) App.addListener('appStateChange', ({ isActive }) => isActive && fn());
  else document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && fn());
}
