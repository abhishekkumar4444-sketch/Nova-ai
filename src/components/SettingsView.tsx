import { BatteryCharging, Lock, Moon, Shield, Sun, Volume2 } from 'lucide-react';
import type {
  AssistantLanguage,
  AssistantServiceStatus,
  MicPermissionState,
  NovaSettings,
} from '../types/nova';
import { AssistantServiceCard } from './AssistantServiceCard';

interface SettingsViewProps {
  settings: NovaSettings;
  permission: MicPermissionState;
  voices: SpeechSynthesisVoice[];
  ttsSupported: boolean;
  serviceStatus: AssistantServiceStatus;
  isListeningNow: boolean;
  serviceBusy: boolean;
  serviceFeedback: string | null;
  onUpdateSettings: (patch: Partial<NovaSettings>) => void;
  onTestVoice: () => void;
  onRequestPermission: () => void;
  onStartService: () => void;
  onStopService: () => void;
  onEmergencyStop: () => void;
  onOpenAppSettings: () => void;
}

const LANGUAGES: Array<{
  id: AssistantLanguage;
  label: string;
  note: string;
}> = [
  { id: 'en-IN', label: 'Hinglish (en-IN)', note: 'Best for mixed Hindi & English' },
  { id: 'hi-IN', label: 'Hindi (hi-IN)', note: 'Devanagari speech & replies' },
  { id: 'en-US', label: 'English (en-US)', note: 'Standard English recognition' },
];

export function SettingsView({
  settings,
  permission,
  voices,
  ttsSupported,
  serviceStatus,
  isListeningNow,
  serviceBusy,
  serviceFeedback,
  onUpdateSettings,
  onTestVoice,
  onRequestPermission,
  onStartService,
  onStopService,
  onEmergencyStop,
  onOpenAppSettings,
}: SettingsViewProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Preferences */}
      <div className="lg:col-span-7 space-y-6">
        {/* Appearance & Language */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Settings
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Configure language, voice feedback, theme, and privacy controls.
            </p>
          </div>

          {/* Theme Switch */}
          <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Appearance
              </h2>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                Switch between dark and light surfaces.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap min-h-[36px] ${
                  settings.theme === 'light'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap min-h-[36px] ${
                  settings.theme === 'dark'
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
            </div>
          </div>

          {/* Language Selector */}
          <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Voice language
            </h2>
            <div className="mt-3 space-y-2">
              {LANGUAGES.map((lang) => {
                const selected = settings.language === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => onUpdateSettings({ language: lang.id })}
                    className={`w-full text-left px-4 py-3 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                      selected
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {lang.label}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lang.note}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-sky-600 dark:text-sky-400 shrink-0">
                      {selected ? 'Active' : 'Select'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Speech Synthesis Settings */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Spoken replies (Text-to-Speech)
              </h2>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {ttsSupported
                  ? 'Let NOVA read every response aloud.'
                  : 'Text-to-Speech is unavailable in this browser.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.ttsEnabled}
              disabled={!ttsSupported}
              onClick={() => onUpdateSettings({ ttsEnabled: !settings.ttsEnabled })}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 disabled:opacity-50 ${
                settings.ttsEnabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform duration-150 ${
                  settings.ttsEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {ttsSupported && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <label htmlFor="tts-rate">Speech speed</label>
                  <span className="font-mono tabular-nums">
                    {settings.ttsRate.toFixed(2)}x
                  </span>
                </div>
                <input
                  id="tts-rate"
                  type="range"
                  min={0.75}
                  max={1.3}
                  step={0.05}
                  value={settings.ttsRate}
                  onChange={(e) =>
                    onUpdateSettings({ ttsRate: Number(e.target.value) })
                  }
                  className="mt-2 w-full accent-sky-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <label htmlFor="tts-pitch">Voice pitch</label>
                  <span className="font-mono tabular-nums">
                    {settings.ttsPitch.toFixed(2)}
                  </span>
                </div>
                <input
                  id="tts-pitch"
                  type="range"
                  min={0.8}
                  max={1.2}
                  step={0.05}
                  value={settings.ttsPitch}
                  onChange={(e) =>
                    onUpdateSettings({ ttsPitch: Number(e.target.value) })
                  }
                  className="mt-2 w-full accent-sky-600"
                />
              </div>

              {voices.length > 0 && (
                <div>
                  <label
                    htmlFor="tts-voice"
                    className="block text-xs text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    System voice
                  </label>
                  <select
                    id="tts-voice"
                    value={settings.voiceURI}
                    onChange={(e) => onUpdateSettings({ voiceURI: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="">Automatic (match selected language)</option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={onTestVoice}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4" />
                <span>Test spoken voice</span>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Foreground Service, Wake Word, Battery & Privacy */}
      <div className="lg:col-span-5 space-y-6">
        <AssistantServiceCard
          status={serviceStatus}
          isListeningNow={isListeningNow}
          busy={serviceBusy}
          feedback={serviceFeedback}
          onStart={onStartService}
          onStop={onStopService}
          onEmergencyStop={onEmergencyStop}
          onOpenSettings={onOpenAppSettings}
        />

        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  “Hey NOVA” background wake word
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Native Android only · Scheduled for Parts 6–7
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={false}
              disabled
              aria-label="Wake word detection unavailable in web preview"
              className="relative w-12 h-7 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0 cursor-not-allowed opacity-70"
            >
              <span className="block w-5 h-5 rounded-full bg-white dark:bg-slate-500 translate-x-1" />
            </button>
          </div>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Browsers do not allow HTML, CSS, or JavaScript to run continuous
            background microphone listening. On Android, this switch will control
            a Foreground Service running an offline wake-word engine with a
            persistent notification stop button.
          </p>
        </section>

        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Permissions & privacy
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                NOVA uses Microphone access strictly when you interact with it.
                No hidden audio recording, no automatic startup after phone
                restart, no accessibility control, and no background audio
                uploads are ever performed.
              </p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Browser mic status: {permission}
              </p>
              {permission !== 'granted' && permission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={onRequestPermission}
                  className="mt-3 min-h-[38px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Request microphone permission
                </button>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-start gap-3">
            <BatteryCharging className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Battery & Android restrictions
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Push-to-talk uses near-zero battery when idle. Future background
                listening (Part 6) requires Android’s foreground-service
                notification and may be paused by battery-saver policies on Xiaomi,
                Realme, or Samsung devices until the user exempts NOVA.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
