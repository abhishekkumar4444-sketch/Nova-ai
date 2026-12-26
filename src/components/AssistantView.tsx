import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { QUICK_COMMANDS } from '../lib/commandProcessor';
import type {
  AssistantLanguage,
  AssistantServiceStatus,
  AssistantStatus,
  CommandHistoryItem,
  MicPermissionState,
  NovaAlarm,
  NovaTask,
  PendingConfirmation,
  ReminderPermissionStatus,
} from '../types/nova';
import { AssistantServiceCard } from './AssistantServiceCard';
import { TasksAlarmsPanel } from './TasksAlarmsPanel';
import { VoiceWaveform } from './VoiceWaveform';

interface AssistantViewProps {
  status: AssistantStatus;
  permission: MicPermissionState;
  language: AssistantLanguage;
  theme: 'dark' | 'light';
  speechSupported: boolean;
  ttsSupported: boolean;
  interimTranscript: string;
  errorMessage: string | null;
  latestEntry: CommandHistoryItem | null;
  recentHistory: CommandHistoryItem[];
  tasks: NovaTask[];
  alarms: NovaAlarm[];
  notificationStatus: ReminderPermissionStatus;
  notificationFeedback: string | null;
  serviceStatus: AssistantServiceStatus;
  serviceBusy: boolean;
  serviceFeedback: string | null;
  pendingConfirmation: PendingConfirmation | null;
  sampleWaveform: () => { bars: number[]; level: number };
  onMicToggle: () => void;
  onSubmitText: (text: string) => void;
  onReplayReply: (entry: CommandHistoryItem) => void;
  onRequestPermission: () => void;
  onLanguageChange: (lang: AssistantLanguage) => void;
  onConfirmAction: () => void;
  onCancelConfirmation: () => void;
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
  onStartService: () => void;
  onStopService: () => void;
  onEmergencyStop: () => void;
  onToggleBackgroundWakeWord: (nextEnabled: boolean) => void;
  onManualMicFallback: () => void;
  onOpenAppSettings: () => void;
  onOpenHistory: () => void;
  onOpenAndroid: () => void;
}

const STATUS_LABELS: Record<AssistantStatus, string> = {
  idle: 'Ready · Push to talk',
  listening: 'Listening · Microphone active',
  processing: 'Processing command',
  responding: 'Speaking reply',
  'awaiting-confirmation': 'Awaiting your confirmation',
  'permission-needed': 'Microphone permission needed',
  error: 'Unable to listen',
};

const PERMISSION_LABELS: Record<MicPermissionState, string> = {
  granted: 'Allowed',
  prompt: 'Not requested yet',
  denied: 'Blocked in browser settings',
  unsupported: 'Unavailable on this browser',
};

const LANGUAGE_OPTIONS: Array<{ id: AssistantLanguage; label: string }> = [
  { id: 'en-IN', label: 'Hinglish' },
  { id: 'hi-IN', label: 'Hindi' },
  { id: 'en-US', label: 'English' },
];

export function AssistantView({
  status,
  permission,
  language,
  theme,
  speechSupported,
  ttsSupported,
  interimTranscript,
  errorMessage,
  latestEntry,
  recentHistory,
  tasks,
  alarms,
  notificationStatus,
  notificationFeedback,
  serviceStatus,
  serviceBusy,
  serviceFeedback,
  pendingConfirmation,
  sampleWaveform,
  onMicToggle,
  onSubmitText,
  onReplayReply,
  onRequestPermission,
  onLanguageChange,
  onConfirmAction,
  onCancelConfirmation,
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
  onStartService,
  onStopService,
  onEmergencyStop,
  onToggleBackgroundWakeWord,
  onManualMicFallback,
  onOpenAppSettings,
  onOpenHistory,
  onOpenAndroid,
}: AssistantViewProps) {
  const [typedCommand, setTypedCommand] = useState('');

  const isListening = status === 'listening';
  const isResponding = status === 'responding';

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = typedCommand.trim();
    if (!trimmed) return;
    onSubmitText(trimmed);
    setTypedCommand('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Primary Voice Stage */}
      <section className="lg:col-span-7 flex flex-col justify-between bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Part 7 · Background wake-word integration & Android compatibility
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                Speak to NOVA
              </h1>
            </div>

            <div
              className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
              role="group"
              aria-label="Voice language"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onLanguageChange(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    language === opt.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <p
            aria-live="polite"
            className={`mt-5 text-sm font-medium ${
              isListening
                ? 'text-sky-600 dark:text-sky-400'
                : status === 'awaiting-confirmation'
                  ? 'text-amber-600 dark:text-amber-400'
                  : status === 'error' || status === 'permission-needed'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {STATUS_LABELS[status]}
          </p>

          {/* Waveform + Animated Microphone Button */}
          <div className="mt-6 flex flex-col items-center">
            <VoiceWaveform
              status={status === 'awaiting-confirmation' ? 'idle' : status}
              theme={theme}
              sampleWaveform={sampleWaveform}
            />

            <div className="relative mt-4 flex items-center justify-center">
              {isListening && (
                <>
                  <span
                    aria-hidden="true"
                    className="absolute w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 border-sky-500/60 animate-nova-ripple pointer-events-none"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute w-24 h-24 sm:w-28 sm:h-28 rounded-full border border-sky-400/50 animate-nova-ripple-delayed pointer-events-none"
                  />
                </>
              )}
              <button
                type="button"
                onClick={onMicToggle}
                aria-label={isListening ? 'Stop listening' : 'Start listening'}
                aria-pressed={isListening}
                className={`relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-500/40 ${
                  isListening
                    ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/30'
                    : isResponding
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                      : 'bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20'
                }`}
              >
                {isListening ? (
                  <MicOff className="w-9 h-9" />
                ) : (
                  <Mic className="w-9 h-9" />
                )}
              </button>
            </div>

            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 text-center">
              {isListening
                ? 'Listening now. Tap Stop or use Emergency Stop below.'
                : serviceStatus.active
                  ? 'Service Active (standby) · Push to talk when ready.'
                  : 'Idle · Push to talk · Hindi, Hinglish, or English commands.'}
            </p>

            <button
              type="button"
              onClick={onEmergencyStop}
              className="mt-3 min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              Emergency Stop Listening
            </button>
          </div>

          {/* Sensitive Action Confirmation Card */}
          {pendingConfirmation && (
            <div
              role="alertdialog"
              aria-labelledby="nova-confirm-title"
              className="mt-5 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800/70"
            >
              <h2
                id="nova-confirm-title"
                className="text-sm font-semibold text-amber-900 dark:text-amber-200"
              >
                {pendingConfirmation.title}
              </h2>
              <p className="mt-1 text-sm text-amber-800 dark:text-amber-300/90 leading-relaxed">
                {pendingConfirmation.description}
              </p>
              <p className="mt-2 text-xs font-mono text-amber-800/80 dark:text-amber-300/70 break-all">
                Android: {pendingConfirmation.androidSnippet}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onConfirmAction}
                  className="min-h-[40px] px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
                >
                  {pendingConfirmation.confirmLabel}
                </button>
                <button
                  type="button"
                  onClick={onCancelConfirmation}
                  className="min-h-[40px] px-4 rounded-lg border border-amber-400/70 dark:border-amber-700 text-sm font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Error Notice */}
          {errorMessage && (
            <div
              role="alert"
              className="mt-5 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
            >
              {errorMessage}
            </div>
          )}

          {/* Transcript & Reply Display */}
          <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                You said
              </p>
              <p className="mt-1 text-base text-slate-900 dark:text-slate-100 min-h-[1.5rem]">
                {interimTranscript
                  ? interimTranscript
                  : latestEntry
                    ? latestEntry.transcript
                    : 'Try “Calculator kholo”, “Kal subah 7 baje alarm lagao”, or “Add task buy milk”.'}
              </p>
            </div>

            {latestEntry && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800/70">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      NOVA reply
                      {latestEntry.success === false ? ' · Needs retry' : ''}
                      {latestEntry.roadmapPart
                        ? ` · ${latestEntry.roadmapPart}`
                        : ''}
                    </p>
                    <p className="mt-1 text-base text-slate-800 dark:text-slate-200 leading-relaxed">
                      {latestEntry.reply}
                    </p>
                    {latestEntry.androidIntent && (
                      <p className="mt-2 text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                        Kotlin: {latestEntry.androidIntent}
                      </p>
                    )}
                  </div>
                  {ttsSupported && (
                    <button
                      type="button"
                      onClick={() => onReplayReply(latestEntry)}
                      aria-label="Replay spoken reply"
                      className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                    >
                      <Volume2 className="w-5 h-5" />
                    </button>
                  )}
                </div>

                {latestEntry.actionUrl && latestEntry.actionLabel && (
                  <div className="mt-4">
                    <a
                      href={latestEntry.actionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-sm font-medium hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                    >
                      <span>{latestEntry.actionLabel}</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Text Fallback & Quick Commands */}
        <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <label htmlFor="nova-text-command" className="sr-only">
              Type a voice command
            </label>
            <input
              id="nova-text-command"
              type="text"
              value={typedCommand}
              onChange={(e) => setTypedCommand(e.target.value)}
              placeholder="Or type a command (fallback if mic is unavailable)..."
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Run</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            {QUICK_COMMANDS.map((item) => (
              <button
                key={item.command}
                type="button"
                onClick={() => onSubmitText(item.command)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Right Column: Foreground Service + Live Tasks/Alarms + Permission + Recent */}
      <div className="lg:col-span-5 flex flex-col gap-6">
        <AssistantServiceCard
          status={serviceStatus}
          isListeningNow={isListening}
          busy={serviceBusy}
          feedback={serviceFeedback}
          onStart={onStartService}
          onStop={onStopService}
          onEmergencyStop={onEmergencyStop}
          onToggleBackgroundWakeWord={onToggleBackgroundWakeWord}
          onManualMicFallback={onManualMicFallback}
          onOpenSettings={onOpenAppSettings}
          compact
        />

        <TasksAlarmsPanel
          tasks={tasks}
          alarms={alarms}
          notificationStatus={notificationStatus}
          notificationFeedback={notificationFeedback}
          onAddTask={onAddTask}
          onToggleTask={onToggleTask}
          onDeleteTask={onDeleteTask}
          onUpdateAlarm={onUpdateAlarm}
          onToggleAlarmComplete={onToggleAlarmComplete}
          onSnoozeAlarm={onSnoozeAlarm}
          onDeleteAlarm={onDeleteAlarm}
          onRequestNotificationPermission={onRequestNotificationPermission}
          onOpenExactAlarmSettings={onOpenExactAlarmSettings}
          onSendTestNotification={onSendTestNotification}
        />

        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
          <div className="flex items-start gap-3">
            {permission === 'granted' ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Microphone permission
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Status: {PERMISSION_LABELS[permission]} · Speech API:{' '}
                {speechSupported ? 'Available' : 'Fallback only'}
              </p>
              <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {permission === 'denied'
                  ? 'Microphone access is blocked. Open your browser site settings, change Microphone to Allow, and refresh the page.'
                  : 'No hidden audio recording, no auto-start after reboot, and no active wake-word detection yet.'}
              </p>

              {permission !== 'granted' && permission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={onRequestPermission}
                  className="mt-3 min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Allow microphone
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onOpenAndroid}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              <span>Inspect Android service & Kotlin files</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Recent commands
            </h2>
            {recentHistory.length > 0 && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                View all
              </button>
            )}
          </div>

          {recentHistory.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              Commands you speak or type are saved locally here.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {recentHistory.map((item) => (
                <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.transcript}
                    </p>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0 font-mono">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                    {item.reply}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
