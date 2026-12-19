// Bridge to Android notifications (Capacitor LocalNotifications). Only does something inside the
// Android app; in the browser every call is a no-op and the permission reads "unsupported".
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { isReminderId, type PlannedReminder } from './reminders';

export type NotifyPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';

const CHANNEL = 'reminders';

export const notificationsSupported = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

const asPermission = (display: string): NotifyPermission => (display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt');

/** Current permission, without asking. */
export async function notificationPermission(): Promise<NotifyPermission> {
  if (!notificationsSupported()) return 'unsupported';
  try {
    return asPermission((await LocalNotifications.checkPermissions()).display);
  } catch {
    return 'prompt';
  }
}

/** Ask for the permission if Android still may ask (Android 13+ shows its dialog once or twice, then it stays denied). */
export async function requestNotificationPermission(): Promise<NotifyPermission> {
  const now = await notificationPermission();
  if (now !== 'prompt') return now;
  try {
    return asPermission((await LocalNotifications.requestPermissions()).display);
  } catch {
    return 'denied';
  }
}

let channelReady = false;
async function ensureChannel() {
  if (channelReady) return;
  await LocalNotifications.createChannel({
    id: CHANNEL,
    name: 'Erinnerungen',
    description: 'Erinnert dich, wenn deine Pflicht-Quests noch offen sind.',
    importance: 4,
    visibility: 1,
  });
  channelReady = true;
}

async function replace(list: PlannedReminder[], clearShown: boolean) {
  const pending = await LocalNotifications.getPending();
  const old = pending.notifications.filter((n) => isReminderId(n.id)).map((n) => ({ id: n.id }));
  if (old.length) await LocalNotifications.cancel({ notifications: old });
  if (clearShown) {
    // today is done: take reminders already on screen away too
    const shown = await LocalNotifications.getDeliveredNotifications();
    const mine = shown.notifications.filter((n) => isReminderId(n.id));
    if (mine.length) await LocalNotifications.removeDeliveredNotifications({ notifications: mine });
  }
  if (!list.length || (await notificationPermission()) !== 'granted') return;
  await ensureChannel();
  await LocalNotifications.schedule({
    notifications: list.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      channelId: CHANNEL,
      // inexact on purpose: a few minutes late is fine and needs no "Alarms & reminders" permission
      isExactNotification: false,
      schedule: { at: r.at, allowWhileIdle: true },
    })),
  });
}

let queue: Promise<void> = Promise.resolve();

/**
 * Replace all pending reminders with `list`. Calls run one after another, so a quick second call
 * never mixes with the first. `clearShown` also removes reminders already shown (today is done).
 */
export function scheduleReminders(list: PlannedReminder[], clearShown = false): Promise<void> {
  if (!notificationsSupported()) return Promise.resolve();
  queue = queue
    .then(() => replace(list, clearShown))
    .catch((e) => console.warn('Questfit: reminders not scheduled', e));
  return queue;
}
