import type {
  CommandHistoryItem,
  NovaAlarm,
  NovaSettings,
  NovaTask,
} from '../types/nova';

const HISTORY_KEY = 'nova_part1_history_v1';
const SETTINGS_KEY = 'nova_part1_settings_v1';
const TASKS_KEY = 'nova_part2_tasks_v1';
const ALARMS_KEY = 'nova_part2_alarms_v1';
const MAX_HISTORY_ITEMS = 60;
const MAX_TASK_ITEMS = 80;
const MAX_ALARM_ITEMS = 40;

export const DEFAULT_SETTINGS: NovaSettings = {
  language: 'en-IN',
  theme: 'dark',
  ttsEnabled: true,
  ttsRate: 1.0,
  ttsPitch: 1.0,
  voiceURI: '',
  autoScrollTranscript: true,
};

export function loadHistory(): CommandHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CommandHistoryItem =>
        item &&
        typeof item.id === 'string' &&
        typeof item.transcript === 'string' &&
        typeof item.reply === 'string' &&
        typeof item.timestamp === 'number',
    );
  } catch {
    return [];
  }
}

export function saveHistory(items: CommandHistoryItem[]): void {
  try {
    window.localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)),
    );
  } catch {
    // Ignore quota errors on restricted devices
  }
}

export function loadSettings(): NovaSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: NovaSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadTasks(): NovaTask[] {
  try {
    const raw = window.localStorage.getItem(TASKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is NovaTask =>
        item &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.completed === 'boolean',
    );
  } catch {
    return [];
  }
}

export function saveTasks(tasks: NovaTask[]): void {
  try {
    window.localStorage.setItem(
      TASKS_KEY,
      JSON.stringify(tasks.slice(0, MAX_TASK_ITEMS)),
    );
  } catch {
    // Ignore storage errors
  }
}

export function loadAlarms(): NovaAlarm[] {
  try {
    const raw = window.localStorage.getItem(ALARMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is NovaAlarm =>
        item &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        typeof item.triggerAt === 'number',
    );
  } catch {
    return [];
  }
}

export function saveAlarms(alarms: NovaAlarm[]): void {
  try {
    window.localStorage.setItem(
      ALARMS_KEY,
      JSON.stringify(alarms.slice(0, MAX_ALARM_ITEMS)),
    );
  } catch {
    // Ignore storage errors
  }
}
