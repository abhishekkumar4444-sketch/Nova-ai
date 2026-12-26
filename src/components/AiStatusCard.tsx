import { Cloud, CloudOff, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AiBackendStatus } from '../types/nova';

interface AiStatusCardProps {
  status: AiBackendStatus;
  checking: boolean;
  onRefresh: () => void;
  compact?: boolean;
}

const STATE_LABEL: Record<AiBackendStatus['state'], string> = {
  checking: 'Checking connection',
  connected: 'Connected',
  'not-configured': 'Server key needed',
  offline: 'Offline',
  unreachable: 'Backend unreachable',
};

const STATE_COLOR: Record<AiBackendStatus['state'], string> = {
  checking: 'text-slate-600 dark:text-slate-300',
  connected: 'text-emerald-600 dark:text-emerald-400',
  'not-configured': 'text-amber-600 dark:text-amber-400',
  offline: 'text-red-600 dark:text-red-400',
  unreachable: 'text-red-600 dark:text-red-400',
};

export function AiStatusCard({
  status,
  checking,
  onRefresh,
  compact = false,
}: AiStatusCardProps) {
  const isHealthy = status.state === 'connected';

  return (
    <section
      className={`bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl ${
        compact ? 'p-5' : 'p-6'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {checking ? (
            <Loader2 className="w-5 h-5 text-sky-600 dark:text-sky-400 animate-spin shrink-0 mt-0.5" />
          ) : isHealthy ? (
            <Cloud className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <CloudOff className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Gemini AI backend
            </h2>
            <p className={`mt-0.5 text-xs font-medium ${STATE_COLOR[status.state]}`}>
              {STATE_LABEL[status.state]} · {status.model}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={checking}
          aria-label="Refresh AI backend status"
          className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {status.message ??
          'General questions in Hindi, Hinglish, and English route through the secure server-side backend.'}
      </p>

      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="font-mono truncate">Route: {status.target}</span>
        <span className="inline-flex items-center gap-1 shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Server-only key</span>
        </span>
      </div>

      {!compact && (
        <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Supported device commands (apps, alarms, reminders, tasks, time/date, and
          confirmations) always run locally first and continue working offline. AI
          responses never execute code or trigger device actions automatically. See{' '}
          <span className="font-mono">BACKEND_SETUP.md</span> for separate APK
          backend hosting instructions.
        </p>
      )}
    </section>
  );
}
