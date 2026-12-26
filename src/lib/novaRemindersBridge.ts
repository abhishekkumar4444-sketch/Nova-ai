import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  NovaAlarm,
  NotificationPermissionState,
  ReminderPermissionStatus,
} from '../types/nova';

interface NativeReminderRecord {
  id: string;
  alarmId: number;
  title: string;
  type: 'alarm' | 'reminder';
  triggerAt: number;
  completed: boolean;
  completedAt?: number;
  snoozedCount?: number;
  createdAt: number;
}

interface NovaRemindersNativePlugin {
  getPermissionStatus(): Promise<ReminderPermissionStatus>;
  requestNotificationPermission(): Promise<{
    notifications: NotificationPermissionState;
    exactAlarms: boolean;
  }>;
  openExactAlarmSettings(): Promise<{ opened: boolean }>;
  openNotificationSettings(): Promise<{ opened: boolean }>;
  scheduleReminder(payload: {
    id: string;
    alarmId?: number;
    title: string;
    type: 'alarm' | 'reminder';
    triggerAt: number;
  }): Promise<{
    scheduled: boolean;
    exact: boolean;
    alarmId: number;
    triggerAt: number;
  }>;
  updateReminder(payload: {
    id: string;
    alarmId?: number;
    title: string;
    type: 'alarm' | 'reminder';
    triggerAt: number;
  }): Promise<{
    scheduled: boolean;
    exact: boolean;
    alarmId: number;
    triggerAt: number;
  }>;
  cancelReminder(payload: { id: string; alarmId?: number }): Promise<{
    cancelled: boolean;
  }>;
  completeReminder(payload: {
    id: string;
    completed: boolean;
  }): Promise<{ updated: boolean; completed?: boolean }>;
  snoozeReminder(payload: {
    id: string;
    minutes: number;
  }): Promise<{
    snoozed: boolean;
    exact: boolean;
    triggerAt: number;
    snoozedCount: number;
  }>;
  getReminders(): Promise<{ reminders: NativeReminderRecord[] }>;
  sendTestNotification(): Promise<{ sent: boolean; reason?: string }>;
}

const NovaRemindersPlugin =
  registerPlugin<NovaRemindersNativePlugin>('NovaReminders');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function generateUniqueAlarmId(): number {
  return Math.floor(2000 + (Date.now() % 900_000) + Math.random() * 900);
}

export function formatReminderDateTime(triggerAt: number, locale = 'en-IN'): string {
  const date = new Date(triggerAt);
  const datePart = date.toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const timePart = date.toLocaleTimeString(locale, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} · ${timePart}`;
}

export async function getReminderPermissionStatus(): Promise<ReminderPermissionStatus> {
  if (isNativeAndroid()) {
    try {
      return await NovaRemindersPlugin.getPermissionStatus();
    } catch {
      return {
        platform: 'android',
        notifications: 'prompt',
        exactAlarms: false,
      };
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      platform: 'web',
      notifications: 'unsupported',
      exactAlarms: false,
    };
  }

  const state: NotificationPermissionState =
    Notification.permission === 'granted'
      ? 'granted'
      : Notification.permission === 'denied'
        ? 'denied'
        : 'prompt';

  return {
    platform: 'web',
    notifications: state,
    exactAlarms: false,
  };
}

export async function requestReminderNotificationPermission(): Promise<{
  notifications: NotificationPermissionState;
  exactAlarms: boolean;
}> {
  if (isNativeAndroid()) {
    return NovaRemindersPlugin.requestNotificationPermission();
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { notifications: 'unsupported', exactAlarms: false };
  }

  try {
    const result = await Notification.requestPermission();
    const mapped: NotificationPermissionState =
      result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'prompt';
    return { notifications: mapped, exactAlarms: false };
  } catch {
    return { notifications: 'denied', exactAlarms: false };
  }
}

export async function openExactAlarmSettings(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await NovaRemindersPlugin.openExactAlarmSettings();
    return Boolean(res.opened);
  } catch {
    return false;
  }
}

export async function openNotificationSettings(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await NovaRemindersPlugin.openNotificationSettings();
    return Boolean(res.opened);
  } catch {
    return false;
  }
}

export async function scheduleNativeReminder(alarm: NovaAlarm): Promise<{
  scheduled: boolean;
  exact: boolean;
  alarmId: number;
  error?: string;
}> {
  const alarmId = alarm.alarmId ?? generateUniqueAlarmId();
  if (alarm.triggerAt <= Date.now() + 500) {
    return {
      scheduled: false,
      exact: false,
      alarmId,
      error: 'Reminder time must be in the future.',
    };
  }

  if (!isNativeAndroid()) {
    return { scheduled: true, exact: false, alarmId };
  }

  try {
    const res = await NovaRemindersPlugin.scheduleReminder({
      id: alarm.id,
      alarmId,
      title: alarm.label,
      type: alarm.type,
      triggerAt: alarm.triggerAt,
    });
    return {
      scheduled: res.scheduled,
      exact: res.exact,
      alarmId: res.alarmId,
    };
  } catch (err) {
    return {
      scheduled: false,
      exact: false,
      alarmId,
      error: err instanceof Error ? err.message : 'Unable to schedule native alarm.',
    };
  }
}

export async function updateNativeReminder(alarm: NovaAlarm): Promise<{
  scheduled: boolean;
  exact: boolean;
  alarmId: number;
  error?: string;
}> {
  if (!isNativeAndroid()) {
    return scheduleNativeReminder(alarm);
  }
  try {
    const res = await NovaRemindersPlugin.updateReminder({
      id: alarm.id,
      alarmId: alarm.alarmId,
      title: alarm.label,
      type: alarm.type,
      triggerAt: alarm.triggerAt,
    });
    return {
      scheduled: res.scheduled,
      exact: res.exact,
      alarmId: res.alarmId,
    };
  } catch (err) {
    return {
      scheduled: false,
      exact: false,
      alarmId: alarm.alarmId ?? generateUniqueAlarmId(),
      error: err instanceof Error ? err.message : 'Unable to update native alarm.',
    };
  }
}

export async function cancelNativeReminder(
  id: string,
  alarmId?: number,
): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await NovaRemindersPlugin.cancelReminder({ id, alarmId });
  } catch {
    // Ignore native cancellation failures when entry already cleared
  }
}

export async function completeNativeReminder(
  id: string,
  completed: boolean,
): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await NovaRemindersPlugin.completeReminder({ id, completed });
  } catch {
    // Ignore when record missing
  }
}

export async function snoozeNativeReminder(
  id: string,
  minutes = 10,
): Promise<{
  snoozed: boolean;
  exact: boolean;
  triggerAt: number;
  snoozedCount?: number;
}> {
  const fallbackTrigger = Date.now() + minutes * 60 * 1000;
  if (!isNativeAndroid()) {
    return { snoozed: true, exact: false, triggerAt: fallbackTrigger };
  }
  try {
    return await NovaRemindersPlugin.snoozeReminder({ id, minutes });
  } catch {
    return { snoozed: false, exact: false, triggerAt: fallbackTrigger };
  }
}

export async function fetchNativeReminders(locale = 'en-IN'): Promise<NovaAlarm[] | null> {
  if (!isNativeAndroid()) return null;
  try {
    const res = await NovaRemindersPlugin.getReminders();
    return (res.reminders ?? []).map((item) => ({
      id: item.id,
      alarmId: item.alarmId,
      type: item.type === 'alarm' ? 'alarm' : 'reminder',
      label: item.title,
      triggerAt: item.triggerAt,
      timeDisplay: formatReminderDateTime(item.triggerAt, locale),
      completed: Boolean(item.completed),
      completedAt: item.completedAt || undefined,
      snoozedCount: item.snoozedCount || 0,
      createdAt: item.createdAt || Date.now(),
    }));
  } catch {
    return null;
  }
}

export async function sendTestNotification(): Promise<{
  sent: boolean;
  reason?: string;
}> {
  if (isNativeAndroid()) {
    try {
      return await NovaRemindersPlugin.sendTestNotification();
    } catch (err) {
      return {
        sent: false,
        reason: err instanceof Error ? err.message : 'Native test notification failed.',
      };
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      sent: false,
      reason:
        'Browser notifications are not supported here. Install the Android APK to test native AlarmManager notifications.',
    };
  }

  if (Notification.permission !== 'granted') {
    return {
      sent: false,
      reason: 'Allow notification permission first to send a test notification.',
    };
  }

  try {
    new Notification('NOVA AI Test', {
      body: 'Web notification preview works. Snooze & Complete actions run natively on Android APK.',
    });
    return { sent: true };
  } catch {
    return {
      sent: false,
      reason:
        'This browser preview sandbox blocks system notifications. Install the Android APK to test native notifications.',
    };
  }
}
