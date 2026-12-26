import { Play, ShieldCheck, Square } from 'lucide-react';
import type { AssistantServiceStatus } from '../types/nova';

interface AssistantServiceCardProps {
  status: AssistantServiceStatus;
  busy: boolean;
  feedback: string | null;
  onStart: () => void;
  onStop: () => void;
  onOpenSettings: () => void;
  compact?: boolean;
}

export function AssistantServiceCard({
  status,
  busy,
  feedback,
  onStart,
  onStop,
  onOpenSettings,
  compact = false,
}: AssistantServiceCardProps) {
  const isNative = status.platform === 'android';
  const showSettingsLink =
    isNative &&
    (status.micPermission === 'denied' ||
      status.notificationPermission === 'denied');

  return (
    <section
      className={`bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl ${
        compact ? 'p-5' : 'p-6'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Assistant Foreground Service
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isNative
              ? `Android native${status.sdkInt ? ` · API ${status.sdkInt}` : ''} · Type: microphone`
              : 'Web preview · Runs natively inside the Android APK'}
          </p>
        </div>
        <div
          aria-live="polite"
          className={`flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
            status.active
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full ${
              status.active
                ? 'bg-emerald-500'
                : 'bg-slate-400 dark:bg-slate-600'
            }`}
          />
          <span>{status.active ? 'Active' : 'Inactive'}</span>
        </div>
      </div>

      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        Starts only when you tap Start and shows a persistent notification with a
        Stop button. Wake-word detection (“Hey NOVA”) is{' '}
        <span className="font-medium text-slate-900 dark:text-slate-100">
          not available yet
        </span>
        , and NOVA never records audio secretly or auto-starts after a reboot.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onStart}
          disabled={busy || status.active}
          className="min-h-[42px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Start Assistant Service</span>
        </button>

        <button
          type="button"
          onClick={onStop}
          disabled={busy || !status.active}
          className="min-h-[42px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 dark:text-slate-100 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
          <span>Stop Service</span>
        </button>
      </div>

      {isNative && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>Mic: {status.micPermission}</span>
          <span>Notifications: {status.notificationPermission}</span>
          {status.active && status.startedAt > 0 && (
            <span className="font-mono tabular-nums">
              Started{' '}
              {new Date(status.startedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>
      )}

      {feedback && (
        <p
          role="status"
          className="mt-3 text-xs leading-relaxed text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 rounded-lg px-3 py-2"
        >
          {feedback}
        </p>
      )}

      {showSettingsLink && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="mt-3 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
        >
          Open Android App Settings to allow permissions
        </button>
      )}

      {!compact && (
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Android 12–15 compliance: requires microphone permission before
            launch, uses explicit user start only, displays a non-dismissible
            service indicator, and stops immediately when you tap Stop Service.
          </span>
        </div>
      )}
    </section>
  );
}
