import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { CommandHistoryItem, CommandKind } from '../types/nova';

interface HistoryViewProps {
  history: CommandHistoryItem[];
  ttsSupported: boolean;
  onReplayReply: (item: CommandHistoryItem) => void;
  onRerunCommand: (command: string) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
  onGoToAssistant: () => void;
}

type HistoryFilter = 'all' | 'ai' | 'apps' | 'alarms_tasks' | 'confirm';

const FILTERS: Array<{ id: HistoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'ai', label: 'Gemini AI' },
  { id: 'apps', label: 'Apps & links' },
  { id: 'alarms_tasks', label: 'Alarms & tasks' },
  { id: 'confirm', label: 'Confirmations' },
];

const KIND_LABELS: Record<CommandKind, string> = {
  open_url: 'Web / link',
  open_app: 'App launch',
  time: 'Time',
  date: 'Date',
  alarm: 'Alarm',
  reminder: 'Reminder',
  reminder_list: 'Reminder list',
  reminder_cancel: 'Reminder cancelled',
  task_add: 'Task added',
  task_list: 'Task list',
  task_complete: 'Task done',
  sensitive_confirm: 'Confirmation',
  greeting: 'Greeting',
  upcoming: 'Native roadmap',
  ai_chat: 'Gemini AI',
  help: 'Help',
};

export function HistoryView({
  history,
  ttsSupported,
  onReplayReply,
  onRerunCommand,
  onDeleteItem,
  onClearAll,
  onGoToAssistant,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (item: CommandHistoryItem) => {
    try {
      await navigator.clipboard.writeText(item.reply);
      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1800);
    } catch {
      // Ignore restricted clipboard permissions
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      if (filter === 'ai' && item.kind !== 'ai_chat') {
        return false;
      }
      if (filter === 'apps' && item.kind !== 'open_url' && item.kind !== 'open_app') {
        return false;
      }
      if (
        filter === 'alarms_tasks' &&
        ![
          'alarm',
          'reminder',
          'reminder_list',
          'reminder_cancel',
          'task_add',
          'task_list',
          'task_complete',
        ].includes(item.kind)
      ) {
        return false;
      }
      if (filter === 'confirm' && item.kind !== 'sensitive_confirm') return false;
      if (!q) return true;
      return (
        item.transcript.toLowerCase().includes(q) ||
        item.reply.toLowerCase().includes(q)
      );
    });
  }, [filter, history, query]);

  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Command history
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Stored locally on this device · {history.length}{' '}
            {history.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[40px] px-4 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-500 transition-colors whitespace-nowrap"
                >
                  Confirm clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Clear history
              </button>
            )}
          </div>
        )}
      </div>

      {/* Search & Filter Toolbar */}
      <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="history-search" className="sr-only">
            Search command history
          </label>
          <input
            id="history-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search spoken commands or replies..."
            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div
          className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto"
          role="group"
          aria-label="Filter command history"
        >
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                filter === f.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty States or List */}
      {history.length === 0 ? (
        <div className="mt-10 py-12 text-center border-t border-slate-200 dark:border-slate-800">
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">
            No commands recorded yet
          </p>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Try asking NOVA to open YouTube, Google, tell the current time, or
            read today’s date.
          </p>
          <button
            type="button"
            onClick={onGoToAssistant}
            className="mt-5 min-h-[42px] px-5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            Go to Assistant
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-8 py-10 text-center border-t border-slate-200 dark:border-slate-800">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No commands match your current search or filter.
          </p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
          {filtered.map((item) => (
            <li
              key={item.id}
              className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {new Date(item.timestamp).toLocaleString([], {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {KIND_LABELS[item.kind]} ·{' '}
                  {item.source === 'voice' ? 'Voice' : 'Typed'}
                </p>
                <p className="mt-1 text-base font-medium text-slate-900 dark:text-slate-100">
                  {item.transcript}
                </p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.reply}
                </p>
                {item.actionUrl && item.actionLabel && (
                  <a
                    href={item.actionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <span>{item.actionLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => onReplayReply(item)}
                    aria-label={`Replay reply for ${item.transcript}`}
                    className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopy(item)}
                  aria-label={`Copy reply for ${item.transcript}`}
                  className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                >
                  {copiedId === item.id ? (
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onRerunCommand(item.transcript)}
                  aria-label={`Run ${item.transcript} again`}
                  className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteItem(item.id)}
                  aria-label={`Delete ${item.transcript}`}
                  className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
