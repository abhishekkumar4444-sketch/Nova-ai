import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type {
  MicPermissionState,
  WakeWordStatus,
  WakeWordStatusState,
} from '../types/nova';

interface NativeWakeWordPayload {
  platform?: 'android' | 'web';
  engine?: 'sherpa-onnx-kws' | 'picovoice-porcupine';
  wakePhrase?: string;
  status?: WakeWordStatusState;
  enabled?: boolean;
  modelReady?: boolean;
  missingFiles?: string[];
  sensitivity?: number;
  commandSessionActive?: boolean;
  lastDetectionAt?: number;
  sdkInt?: number;
  micPermission?: MicPermissionState;
  message?: string;
}

export interface WakeWordDetectedEvent {
  phrase: string;
  confidence: number;
  timestamp: number;
}

interface NovaWakeWordPlugin {
  startWakeWord(): Promise<NativeWakeWordPayload>;
  stopWakeWord(): Promise<NativeWakeWordPayload>;
  getWakeWordStatus(): Promise<NativeWakeWordPayload>;
  setWakeWordSensitivity(options: { sensitivity: number }): Promise<NativeWakeWordPayload>;
  setCommandSessionActive(options: { active: boolean }): Promise<NativeWakeWordPayload>;
  playAcknowledgementSound(): Promise<{ played: boolean }>;
  addListener(
    eventName: 'wakeWordDetected',
    listenerFunc: (event: WakeWordDetectedEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'wakeWordStatusChanged',
    listenerFunc: (data: NativeWakeWordPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const NovaWakeWordNative = registerPlugin<NovaWakeWordPlugin>('NovaWakeWord');

const DEFAULT_MISSING_FILES = [
  'encoder.int8.onnx (or encoder.onnx)',
  'decoder.onnx',
  'joiner.int8.onnx (or joiner.onnx)',
  'tokens.txt',
  'keywords.txt',
];

function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(0.9, Math.max(0.1, Number(value.toFixed(2))));
}

function normalizeStatus(
  payload: NativeWakeWordPayload,
  fallbackPlatform: 'android' | 'web',
): WakeWordStatus {
  return {
    platform: payload.platform ?? fallbackPlatform,
    engine: payload.engine ?? 'sherpa-onnx-kws',
    wakePhrase: payload.wakePhrase ?? 'Hey NOVA',
    status: payload.status ?? 'stopped',
    enabled: Boolean(payload.enabled),
    modelReady: Boolean(payload.modelReady),
    missingFiles: Array.isArray(payload.missingFiles) ? payload.missingFiles : [],
    sensitivity: clampSensitivity(payload.sensitivity ?? 0.5),
    commandSessionActive: Boolean(payload.commandSessionActive),
    lastDetectionAt:
      typeof payload.lastDetectionAt === 'number' ? payload.lastDetectionAt : 0,
    sdkInt: payload.sdkInt,
    micPermission: payload.micPermission ?? 'prompt',
    message: payload.message,
  };
}

let webSensitivity = 0.5;

function webFallback(overrides: Partial<WakeWordStatus> = {}): WakeWordStatus {
  return {
    platform: 'web',
    engine: 'sherpa-onnx-kws',
    wakePhrase: 'Hey NOVA',
    status: overrides.status ?? 'stopped',
    enabled: false,
    modelReady: false,
    missingFiles: DEFAULT_MISSING_FILES,
    sensitivity: webSensitivity,
    commandSessionActive: false,
    lastDetectionAt: 0,
    micPermission: 'prompt',
    message:
      overrides.message ??
      'Offline “Hey NOVA” detection runs natively on Android with bundled model files. Use the manual microphone button here.',
  };
}

export async function getWakeWordStatus(): Promise<WakeWordStatus> {
  if (isNativeAndroid()) {
    try {
      const payload = await NovaWakeWordNative.getWakeWordStatus();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        ...webFallback({ status: 'error' }),
        platform: 'android',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to read native wake-word status.',
      };
    }
  }
  return webFallback();
}

export async function startWakeWord(): Promise<WakeWordStatus> {
  if (isNativeAndroid()) {
    try {
      const payload = await NovaWakeWordNative.startWakeWord();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        ...webFallback({ status: 'error' }),
        platform: 'android',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to start wake-word detection.',
      };
    }
  }

  return webFallback({
    status: 'error',
    message:
      'Browser preview cannot run offline “Hey NOVA” wake-word detection. Bundle the Sherpa-ONNX KWS model (or Porcupine .ppn) in Android assets/wakeword/, or use Push-to-Talk.',
  });
}

export async function stopWakeWord(): Promise<WakeWordStatus> {
  if (isNativeAndroid()) {
    try {
      const payload = await NovaWakeWordNative.stopWakeWord();
      return normalizeStatus(payload, 'android');
    } catch {
      return {
        ...webFallback({ status: 'stopped' }),
        platform: 'android',
        message: 'Wake-word detection stopped.',
      };
    }
  }

  return webFallback({
    status: 'stopped',
    message: 'Wake-word detection stopped.',
  });
}

export async function setWakeWordSensitivity(
  sensitivity: number,
): Promise<WakeWordStatus> {
  const clamped = clampSensitivity(sensitivity);
  webSensitivity = clamped;
  if (isNativeAndroid()) {
    try {
      const payload = await NovaWakeWordNative.setWakeWordSensitivity({
        sensitivity: clamped,
      });
      return normalizeStatus(payload, 'android');
    } catch {
      return { ...webFallback({ sensitivity: clamped }), platform: 'android' };
    }
  }
  return webFallback({ sensitivity: clamped });
}

export async function setWakeWordCommandActive(active: boolean): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await NovaWakeWordNative.setCommandSessionActive({ active });
  } catch {
    // Non-fatal on devices without wake-word engine
  }
}

export async function playWakeWordChime(): Promise<void> {
  if (isNativeAndroid()) {
    try {
      await NovaWakeWordNative.playAcknowledgementSound();
      return;
    } catch {
      // Fall through to subtle Web Audio chime
    }
  }

  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.19);
    window.setTimeout(() => void ctx.close().catch(() => {}), 260);
  } catch {
    // Best-effort chime
  }
}

export async function subscribeToWakeWordEvents(handlers: {
  onDetected: (event: WakeWordDetectedEvent) => void;
  onStatusChanged: (status: WakeWordStatus) => void;
}): Promise<() => void> {
  if (!isNativeAndroid()) return () => {};
  const removers: Array<() => void> = [];
  try {
    const h1 = await NovaWakeWordNative.addListener('wakeWordDetected', (ev) => {
      handlers.onDetected(ev);
    });
    removers.push(() => void h1.remove());

    const h2 = await NovaWakeWordNative.addListener(
      'wakeWordStatusChanged',
      (data) => {
        handlers.onStatusChanged(normalizeStatus(data, 'android'));
      },
    );
    removers.push(() => void h2.remove());
  } catch {
    // Ignore when unavailable
  }

  return () => {
    removers.forEach((fn) => fn());
  };
}
