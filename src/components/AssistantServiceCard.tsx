import { Mic, OctagonX, Play, ShieldCheck, Square } from 'lucide-react';
import type { AssistantServiceStatus } from '../types/nova';

interface AssistantServiceCardProps {
  status: AssistantServiceStatus;
  isListeningNow: boolean;
  busy: boolean;
  feedback: string | null;
  onStart: () => void;
  onStop: () => void;
  onEmergencyStop: () => void;
  onToggleBackgroundWakeWord: (nextEnabled: boolean) => void;
  onManualMicFallback: () => void;
  onOpenSettings: () => void;
  compact?: boolean;
}

export function AssistantServiceCard({
  status,
  isListeningNow,
  busy,
  feedback,
  onStart,
  onStop,
  onEmergencyStop,
  onToggleBackgroundWakeWord,
  onManualMicFallback,
  onOpenSettings,
  compact = false,
}: AssistantServiceCardProps) {
  const isNative = status.platform === 'android';
  const showSettingsLink =
    isNative &&
    (status.micPermission === 'denied' ||
      status.notificationPermission === 'denied');

  const effectiveState = isListeningNow || status.listening
    ? 'command_listening'
    : status.backgroundWakeWordState;

  const stateMeta =
    effectiveState === 'command_listening'
      ? {
          label: 'Command Listening',
          dot: 'bg-sky-500',
          text: 'text-sky-600 dark:text-sky-400',
        }
      : effectiveState === 'wake_word_active'
        ? {
            label: 'Wake Word Active',
            dot: 'bg-emerald-500',
            text: 'text-emerald-600 dark:text-emerald-400',
          }
        : effectiveState === 'error'
          ? {
              label: 'Error',
              dot: 'bg-red-500',
              text: 'text-red-600 dark:text-red-400',
            }
          : {
              label: 'Stopped',
              dot: 'bg-slate-400 dark:bg-slate-600',
              text: 'text-slate-500 dark:text-slate-400',
            };

  return (
    <section
      className={`bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl ${
        compact ? 'p-5' : 'p-6'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Background Service & Wake-Word
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isNative
              ? `Android${status.sdkInt ? ` · API ${status.sdkInt}` : ''} · Service: ${status.active ? 'Active' : 'Inactive'} · Audio: ${status.audioOwner}`
              : 'Web preview · Background service runs inside Android APK'}
          </p>
        </div>
        <div
          aria-live="polite"
          className={`flex items-center gap-1.5 text-xs font-semibold shrink-0 ${stateMeta.text}`}
        >
          <span aria-hidden="true" className={`w-2 h-2 rounded-full ${stateMeta.dot}`} />
          <span>{stateMeta.label}</span>
        </div>
      </div>

      {/* Background Wake-Word ON/OFF row */}
      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Background wake-word (“Hey NOVA”)
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {status.wakeWordSupported
              ? 'Compatible offline model detected. Pauses automatically before command capture.'
              : 'Requires Part 6 offline model in assets/wakeword/. Uses safe notification fallback when minimized.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={status.backgroundWakeWordEnabled}
          disabled={busy}
          aria-label="Toggle background wake-word"
          onClick={() => onToggleBackgroundWakeWord(!status.backgroundWakeWordEnabled)}
          className={`relative w-12 h-7 rounded-full transition-colors shrink-0 disabled:opacity-50 ${
            status.backgroundWakeWordEnabled
              ? 'bg-sky-600'
              : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            className={`block w-5 h-5 rounded-full bg-white shadow transition-transform duration-150 ${
              status.backgroundWakeWordEnabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onStart}
          disabled={busy || status.active}
          className="min-h-[40px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Start Service</span>
        </button>

        <button
          type="button"
          onClick={onStop}
          disabled={busy || !status.active}
          className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Square className="w-3 h-3 fill-current" />
          <span>Stop Service</span>
        </button>

        <button
          type="button"
          onClick={onEmergencyStop}
          className="min-h-[40px] px-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <OctagonX className="w-3.5 h-3.5" />
          <span>Emergency Stop</span>
        </button>

        <button
          type="button"
          onClick={onManualMicFallback}
          className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Mic className="w-3.5 h-3.5" />
          <span>Manual mic</span>
        </button>
      </div>

      {isNative && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>Mic: {status.micPermission}</span>
          <span>Notifications: {status.notificationPermission}</span>
          {status.deviceLocked && <span>Device locked (prompt fallback)</span>}
          {!status.screenInteractive && <span>Screen off</span>}
          {status.foregroundFallbackActive && (
            <span className="text-amber-600 dark:text-amber-400 font-medium">
              Tap notification to speak
            </span>
          )}
          {status.emergencyStopped && (
            <span className="text-red-600 dark:text-red-400 font-medium">
              Auto-restart blocked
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
            Android 12–15 compatible: single microphone owner, no lock-screen
            bypass, no boot auto-start, no hidden accessibility services, and no
            battery optimization exemption requested. Minimized or screen-off
            detections post a foreground “Tap to speak” notification.
          </span>
        </div>
      )}
    </section>
  );
}
