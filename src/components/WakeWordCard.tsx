import { AlertTriangle, Mic, Volume2 } from 'lucide-react';
import type { WakeWordStatus } from '../types/nova';

interface WakeWordCardProps {
  status: WakeWordStatus;
  busy: boolean;
  feedback: string | null;
  onToggle: (nextEnabled: boolean) => void;
  onSensitivityChange: (value: number) => void;
  onTestChime: () => void;
  onManualMicFallback: () => void;
}

const STATUS_META: Record<
  WakeWordStatus['status'],
  { label: string; dot: string; text: string }
> = {
  ready: {
    label: 'Ready',
    dot: 'bg-sky-500',
    text: 'text-sky-600 dark:text-sky-400',
  },
  listening: {
    label: 'Listening',
    dot: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
  },
  stopped: {
    label: 'Stopped',
    dot: 'bg-slate-400 dark:bg-slate-600',
    text: 'text-slate-500 dark:text-slate-400',
  },
  error: {
    label: 'Error',
    dot: 'bg-red-500',
    text: 'text-red-600 dark:text-red-400',
  },
};

export function WakeWordCard({
  status,
  busy,
  feedback,
  onToggle,
  onSensitivityChange,
  onTestChime,
  onManualMicFallback,
}: WakeWordCardProps) {
  const meta = STATUS_META[status.status] ?? STATUS_META.stopped;

  return (
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            “Hey NOVA” wake-word detection
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Engine: {status.engine === 'picovoice-porcupine' ? 'Picovoice Porcupine' : 'Sherpa-ONNX KWS (offline)'}
            {' · '}
            {status.modelReady ? 'Model ready' : 'Model missing'}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={status.enabled}
          disabled={busy}
          aria-label="Toggle Hey NOVA wake-word detection"
          onClick={() => onToggle(!status.enabled)}
          className={`relative w-12 h-7 rounded-full transition-colors shrink-0 disabled:opacity-60 ${
            status.enabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            className={`block w-5 h-5 rounded-full bg-white shadow transition-transform duration-150 ${
              status.enabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs">
        <div
          aria-live="polite"
          className={`flex items-center gap-1.5 font-semibold ${meta.text}`}
        >
          <span aria-hidden="true" className={`w-2 h-2 rounded-full ${meta.dot}`} />
          <span>Status: {meta.label}</span>
        </div>
        <span className="text-slate-500 dark:text-slate-400">
          {status.platform === 'android' ? 'Android native' : 'Web preview'}
        </span>
      </div>

      {!status.modelReady && (
        <div className="rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Custom offline “Hey NOVA” model required</span>
          </div>
          <p>
            No unrestricted continuous SpeechRecognizer restart loop is used.
            Place Sherpa-ONNX KWS files (no API key required) in{' '}
            <code className="font-mono text-[11px]">
              android/app/src/main/assets/wakeword/
            </code>{' '}
            or add a Porcupine <code className="font-mono text-[11px]">.ppn</code>{' '}
            file with a secure native AccessKey.
          </p>
          {status.missingFiles.length > 0 && (
            <p className="font-mono text-[11px] opacity-90">
              Missing: {status.missingFiles.join(', ')}
            </p>
          )}
        </div>
      )}

      <div>
        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
          <label htmlFor="wake-word-sensitivity">Detection sensitivity</label>
          <span className="font-mono tabular-nums">
            {status.sensitivity.toFixed(2)}
          </span>
        </div>
        <input
          id="wake-word-sensitivity"
          type="range"
          min={0.1}
          max={0.9}
          step={0.05}
          value={status.sensitivity}
          onChange={(e) => onSensitivityChange(Number(e.target.value))}
          className="mt-2 w-full accent-sky-600"
        />
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Lower reduces false triggers; higher makes “Hey NOVA” easier to trigger.
        </p>
      </div>

      {feedback && (
        <p
          role="status"
          className="text-xs leading-relaxed text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 rounded-lg px-3 py-2"
        >
          {feedback}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onManualMicFallback}
          className="min-h-[40px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Mic className="w-3.5 h-3.5" />
          <span>Manual microphone</span>
        </button>

        <button
          type="button"
          onClick={onTestChime}
          className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Volume2 className="w-3.5 h-3.5" />
          <span>Test acknowledgement chime</span>
        </button>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        Requires explicit microphone permission. No hidden recording, no audio
        uploads, no auto-start after reboot, and halts immediately on Emergency Stop.
      </p>
    </section>
  );
}
