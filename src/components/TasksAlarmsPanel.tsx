import { useState, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  Circle,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  NovaAlarm,
  NovaTask,
  ReminderPermissionStatus,
} from '../types/nova';

interface TasksAlarmsPanelProps {
  tasks: NovaTask[];
  alarms: NovaAlarm[];
  notificationStatus: ReminderPermissionStatus;
  notificationFeedback: string | null;
  onAddTask: (title: string) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onUpdateAlarm: (id: string, title: string, triggerAt: number) => void;
  onToggleAlarmComplete: (id: string) => void;
  onSnoozeAlarm: (id: string) => void;
  onDeleteAlarm: (id: string) => void;
  onRequestNotificationPermission: () => void;
  onOpenExactAlarmSettings: () => void;
  onSendTestNotification: () => void;
}

function toLocalDateTimeInput(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TasksAlarmsPanel({
  tasks,
  alarms,
  notificationStatus,
  notificationFeedback,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onUpdateAlarm,
  onToggleAlarmComplete,
  onSnoozeAlarm,
  onDeleteAlarm,
  onRequestNotificationPermission,
  onOpenExactAlarmSettings,
  onSendTestNotification,
}: TasksAlarmsPanelProps) {
  const [newTask, setNewTask] = useState('');
  const [reminderFilter, setReminderFilter] = useState<'pending' | 'completed'>('pending');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDateTime, setEditDateTime] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const pendingTaskCount = tasks.filter((t) => !t.completed).length;
  const pendingReminders = alarms
    .filter((a) => !a.completed)
    .sort((a, b) => a.triggerAt - b.triggerAt);
  const completedReminders = alarms
    .filter((a) => Boolean(a.completed))
    .sort((a, b) => (b.completedAt ?? b.triggerAt) - (a.completedAt ?? a.triggerAt));

  const visibleReminders =
    reminderFilter === 'pending' ? pendingReminders : completedReminders;

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = newTask.trim();
    if (!cleaned) return;
    onAddTask(cleaned);
    setNewTask('');
  };

  const startEdit = (alarm: NovaAlarm) => {
    setEditingId(alarm.id);
    setEditTitle(alarm.label);
    setEditDateTime(toLocalDateTimeInput(alarm.triggerAt));
    setEditError(null);
  };

  const saveEdit = (event: FormEvent) => {
    event.preventDefault();
    if (!editingId) return;
    const cleanTitle = editTitle.trim();
    if (!cleanTitle) {
      setEditError('Enter a reminder title.');
      return;
    }
    const parsedMs = new Date(editDateTime).getTime();
    if (!Number.isFinite(parsedMs)) {
      setEditError('Enter a valid date and time.');
      return;
    }
    if (parsedMs <= Date.now() + 500) {
      setEditError('Reminder time must be in the future.');
      return;
    }
    onUpdateAlarm(editingId, cleanTitle, parsedMs);
    setEditingId(null);
    setEditError(null);
  };

  const permissionLabel =
    notificationStatus.notifications === 'granted'
      ? 'Allowed'
      : notificationStatus.notifications === 'denied'
        ? 'Blocked'
        : notificationStatus.notifications === 'unsupported'
          ? 'Unavailable'
          : 'Not requested';

  const showExactAlarmButton =
    notificationStatus.platform === 'android' &&
    (notificationStatus.sdkInt ?? 0) >= 31 &&
    !notificationStatus.exactAlarms;

  return (
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
      {/* Upcoming Reminders (Part 3) */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Upcoming reminders
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {pendingReminders.length} pending · {completedReminders.length} completed ·{' '}
              {notificationStatus.platform === 'android' ? 'Native AlarmManager' : 'Web preview'}
            </p>
          </div>

          <div
            className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
            role="group"
            aria-label="Filter reminders"
          >
            <button
              type="button"
              onClick={() => setReminderFilter('pending')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                reminderFilter === 'pending'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Pending
            </button>
            <button
              type="button"
              onClick={() => setReminderFilter('completed')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                reminderFilter === 'completed'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Completed
            </button>
          </div>
        </div>

        {/* Notification Permission Status & Actions */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Notifications: <span className="font-medium text-slate-800 dark:text-slate-200">{permissionLabel}</span>
            {notificationStatus.platform === 'android'
              ? ` · Exact alarms: ${notificationStatus.exactAlarms ? 'Allowed' : 'Inexact fallback'}`
              : ''}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {notificationStatus.notifications !== 'granted' &&
              notificationStatus.notifications !== 'unsupported' && (
                <button
                  type="button"
                  onClick={onRequestNotificationPermission}
                  className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Allow notifications
                </button>
              )}
            {showExactAlarmButton && (
              <button
                type="button"
                onClick={onOpenExactAlarmSettings}
                className="min-h-[34px] px-3 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors whitespace-nowrap"
              >
                Enable exact alarms
              </button>
            )}
            <button
              type="button"
              onClick={onSendTestNotification}
              className="min-h-[34px] px-3 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors whitespace-nowrap"
            >
              Test notification
            </button>
          </div>
        </div>

        {notificationFeedback && (
          <p
            role="status"
            className="mt-2 text-xs text-slate-600 dark:text-slate-300"
          >
            {notificationFeedback}
          </p>
        )}

        {/* Reminder List */}
        {visibleReminders.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {reminderFilter === 'pending'
              ? 'Try “Remind me to study tomorrow at 6 PM” or “Kal subah 7 baje mujhe uthne ki yaad dilana”.'
              : 'Completed reminders will appear here.'}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {visibleReminders.map((alarm) => (
              <li key={alarm.id} className="py-2.5">
                {editingId === alarm.id ? (
                  <form onSubmit={saveEdit} className="space-y-2">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Reminder title"
                      className="w-full min-h-[36px] px-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <input
                      type="datetime-local"
                      value={editDateTime}
                      onChange={(e) => setEditDateTime(e.target.value)}
                      className="w-full min-h-[36px] px-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    {editError && (
                      <p className="text-xs text-red-600 dark:text-red-400">
                        {editError}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="min-h-[32px] px-3 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditError(null);
                        }}
                        className="min-h-[32px] px-3 rounded-md border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleAlarmComplete(alarm.id)}
                        aria-label={
                          alarm.completed
                            ? `Reopen ${alarm.label}`
                            : `Mark ${alarm.label} completed`
                        }
                        className="mt-0.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-full"
                      >
                        {alarm.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium truncate ${
                            alarm.completed
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {alarm.label}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {alarm.timeDisplay} ·{' '}
                          {alarm.type === 'alarm' ? 'Alarm' : 'Reminder'}
                          {alarm.snoozedCount ? ` · Snoozed ${alarm.snoozedCount}x` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {!alarm.completed && (
                        <>
                          <button
                            type="button"
                            onClick={() => onSnoozeAlarm(alarm.id)}
                            aria-label={`Snooze ${alarm.label} by 10 minutes`}
                            title="Snooze +10m"
                            className="min-w-[32px] min-h-[32px] rounded-md flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Clock className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(alarm)}
                            aria-label={`Edit ${alarm.label}`}
                            title="Edit reminder"
                            className="min-w-[32px] min-h-[32px] rounded-md flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteAlarm(alarm.id)}
                        aria-label={`Delete ${alarm.label}`}
                        title="Delete reminder"
                        className="min-w-[32px] min-h-[32px] rounded-md flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Tasks */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Tasks
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {pendingTaskCount} pending · {tasks.length} total
          </span>
        </div>

        <form onSubmit={handleAdd} className="mt-3 flex items-center gap-2">
          <label htmlFor="quick-task-input" className="sr-only">
            Add a task
          </label>
          <input
            id="quick-task-input"
            type="text"
            value={newTask}
            onChange={(e) => setNewTask(e.target.value)}
            placeholder="Add a task..."
            className="flex-1 min-h-[38px] px-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <button
            type="submit"
            aria-label="Add task"
            className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center hover:opacity-90 transition-opacity shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>

        {tasks.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Say “Add task buy milk” or add one above.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto">
            {tasks.map((task) => (
              <li
                key={task.id}
                className="py-2 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => onToggleTask(task.id)}
                  className="flex items-center gap-2.5 text-left min-w-0 flex-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded"
                >
                  {task.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span
                    className={`text-sm truncate ${
                      task.completed
                        ? 'line-through text-slate-400 dark:text-slate-500'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {task.title}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteTask(task.id)}
                  aria-label={`Delete task ${task.title}`}
                  className="min-w-[32px] min-h-[32px] rounded-md flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
