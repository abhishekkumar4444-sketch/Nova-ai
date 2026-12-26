import { useState, type FormEvent } from 'react';
import { Bell, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import type { NovaAlarm, NovaTask } from '../types/nova';

interface TasksAlarmsPanelProps {
  tasks: NovaTask[];
  alarms: NovaAlarm[];
  onAddTask: (title: string) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onDeleteAlarm: (id: string) => void;
}

export function TasksAlarmsPanel({
  tasks,
  alarms,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onDeleteAlarm,
}: TasksAlarmsPanelProps) {
  const [newTask, setNewTask] = useState('');
  const pendingCount = tasks.filter((t) => !t.completed).length;

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = newTask.trim();
    if (!cleaned) return;
    onAddTask(cleaned);
    setNewTask('');
  };

  return (
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
      {/* Tasks */}
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Tasks
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {pendingCount} pending · {tasks.length} total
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
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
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

      {/* Alarms & Reminders */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Alarms & reminders
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {alarms.length} saved
          </span>
        </div>

        {alarms.length === 0 ? (
          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
            Try “Kal subah 7 baje alarm lagao” or “Shaam 5 baje video upload yaad dilana”.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto">
            {alarms.map((alarm) => (
              <li
                key={alarm.id}
                className="py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                      {alarm.label}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {alarm.timeDisplay} ·{' '}
                      {alarm.type === 'alarm' ? 'Alarm' : 'Reminder'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteAlarm(alarm.id)}
                  aria-label={`Remove ${alarm.label}`}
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
