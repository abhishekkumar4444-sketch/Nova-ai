import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type {
  AssistantServiceStatus,
  AudioOwner,
  BackgroundWakeWordState,
  MicPermissionState,
  NotificationPermissionState,
} from '../types/nova';

interface NativeServicePayload {
  platform?: 'android' | 'web';
  active?: boolean;
  listening?: boolean;
  emergencyStopped?: boolean;
  serviceState?: 'idle' | 'listening' | 'service-active';
  backgroundWakeWordEnabled?: boolean;
  backgroundWakeWordState?: BackgroundWakeWordState;
  audioOwner?: AudioOwner;
  deviceLocked?: boolean;
  screenInteractive?: boolean;
  appInForeground?: boolean;
  foregroundFallbackActive?: boolean;
  batteryExemptionRequested?: boolean;
  accessibilityUsed?: boolean;
  lastStopReason?: string;
  started?: boolean;
  stopped?: boolean;
  stoppedListening?: boolean;
  startedAt?: number;
  sdkInt?: number;
  micPermission?: MicPermissionState;
  notificationPermission?: NotificationPermissionState;
  wakeWordSupported?: boolean;
  recordingAudio?: boolean;
  foregroundType?: 'microphone';
  message?: string;
}

interface NovaAssistantServicePlugin {
  startService(): Promise<NativeServicePayload>;
  stopService(): Promise<NativeServicePayload>;
  stopListening(): Promise<NativeServicePayload>;
  getServiceStatus(): Promise<NativeServicePayload>;
  getListeningStatus(): Promise<NativeServicePayload>;
  getCompatibilityStatus(): Promise<NativeServicePayload>;
  setListeningState(options: { listening: boolean }): Promise<NativeServicePayload>;
  startBackgroundWakeWord(): Promise<NativeServicePayload>;
  stopBackgroundWakeWord(): Promise<NativeServicePayload>;
  openAppSettings(): Promise<{ opened: boolean }>;
  addListener(
    eventName: 'assistantStatusChanged',
    listenerFunc: (data: NativeServicePayload) => void,
  ): Promise<PluginListenerHandle>;
}

const NovaAssistantServiceNative =
  registerPlugin<NovaAssistantServicePlugin>('NovaAssistantService');

export function isNativeAndroidPlatform(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function normalizeStatus(
  payload: NativeServicePayload,
  fallbackPlatform: 'android' | 'web',
): AssistantServiceStatus {
  const active = Boolean(payload.active);
  const listening = Boolean(payload.listening);
  const serviceState =
    payload.serviceState ??
    (listening ? 'listening' : active ? 'service-active' : 'idle');
  const bgEnabled = Boolean(payload.backgroundWakeWordEnabled);
  const bgState: BackgroundWakeWordState =
    payload.backgroundWakeWordState ??
    (listening ? 'command_listening' : bgEnabled ? 'wake_word_active' : 'stopped');

  return {
    platform: payload.platform ?? fallbackPlatform,
    active,
    listening,
    emergencyStopped: Boolean(payload.emergencyStopped),
    serviceState,
    backgroundWakeWordEnabled: bgEnabled,
    backgroundWakeWordState: bgState,
    audioOwner: payload.audioOwner ?? (listening ? 'command' : bgEnabled ? 'wake_word' : 'none'),
    deviceLocked: Boolean(payload.deviceLocked),
    screenInteractive: payload.screenInteractive ?? true,
    appInForeground: payload.appInForeground ?? true,
    foregroundFallbackActive: Boolean(payload.foregroundFallbackActive),
    batteryExemptionRequested: false,
    accessibilityUsed: false,
    lastStopReason: payload.lastStopReason ?? '',
    startedAt: typeof payload.startedAt === 'number' ? payload.startedAt : 0,
    sdkInt: payload.sdkInt,
    micPermission: payload.micPermission ?? 'prompt',
    notificationPermission: payload.notificationPermission ?? 'prompt',
    wakeWordSupported: Boolean(payload.wakeWordSupported),
    recordingAudio: false,
    foregroundType: 'microphone',
    message: payload.message,
  };
}

function webFallbackStatus(
  overrides: Partial<AssistantServiceStatus> = {},
): AssistantServiceStatus {
  const active = overrides.active ?? false;
  const listening = overrides.listening ?? false;
  return {
    platform: 'web',
    active,
    listening,
    emergencyStopped: overrides.emergencyStopped ?? false,
    serviceState: listening ? 'listening' : active ? 'service-active' : 'idle',
    backgroundWakeWordEnabled: false,
    backgroundWakeWordState: overrides.backgroundWakeWordState ?? 'stopped',
    audioOwner: 'none',
    deviceLocked: false,
    screenInteractive: true,
    appInForeground: true,
    foregroundFallbackActive: false,
    batteryExemptionRequested: false,
    accessibilityUsed: false,
    lastStopReason: overrides.lastStopReason ?? '',
    startedAt: 0,
    micPermission: 'prompt',
    notificationPermission: 'unsupported',
    wakeWordSupported: false,
    recordingAudio: false,
    foregroundType: 'microphone',
    message: overrides.message,
  };
}

export async function getAssistantServiceStatus(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.getServiceStatus();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        ...webFallbackStatus({ backgroundWakeWordState: 'error' }),
        platform: 'android',
        notificationPermission: 'prompt',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to read native service status.',
      };
    }
  }
  return webFallbackStatus();
}

export async function getNativeListeningStatus(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.getListeningStatus();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        ...webFallbackStatus({ backgroundWakeWordState: 'error' }),
        platform: 'android',
        notificationPermission: 'prompt',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to read native listening status.',
      };
    }
  }
  return webFallbackStatus();
}

export async function startAssistantService(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.startService();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        ...webFallbackStatus({ backgroundWakeWordState: 'error' }),
        platform: 'android',
        notificationPermission: 'prompt',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to start the Android foreground service.',
      };
    }
  }

  return webFallbackStatus({
    message:
      'Web preview cannot start a native Android Foreground Service or persistent notification. Install the Android APK built by GitHub Actions to test it on-device.',
  });
}

export async function startBackgroundWakeWord(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.startBackgroundWakeWord();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        ...webFallbackStatus({ backgroundWakeWordState: 'error' }),
        platform: 'android',
        notificationPermission: 'prompt',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to start background wake-word.',
      };
    }
  }

  return webFallbackStatus({
    backgroundWakeWordState: 'error',
    message:
      'Background wake-word detection runs only on Android with a compatible Part 6 offline model bundled in assets/wakeword/. Use the manual microphone fallback here.',
  });
}

export async function stopBackgroundWakeWord(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.stopBackgroundWakeWord();
      return normalizeStatus(payload, 'android');
    } catch {
      return {
        ...webFallbackStatus({ backgroundWakeWordState: 'stopped' }),
        platform: 'android',
        notificationPermission: 'prompt',
        message: 'Background wake-word stopped.',
      };
    }
  }

  return webFallbackStatus({
    backgroundWakeWordState: 'stopped',
    message: 'Background wake-word stopped.',
  });
}

export async function stopAssistantService(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.stopService();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        ...webFallbackStatus({
          emergencyStopped: true,
          backgroundWakeWordState: 'stopped',
          lastStopReason: 'error_fallback',
        }),
        platform: 'android',
        notificationPermission: 'prompt',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to stop the Android foreground service.',
      };
    }
  }

  return webFallbackStatus({
    emergencyStopped: true,
    backgroundWakeWordState: 'stopped',
    lastStopReason: 'app_stop_service',
    message: 'Service is inactive. Audio processing stopped.',
  });
}

export async function stopNativeListening(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.stopListening();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        ...webFallbackStatus({
          emergencyStopped: true,
          backgroundWakeWordState: 'stopped',
          lastStopReason: 'error_fallback',
        }),
        platform: 'android',
        notificationPermission: 'prompt',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to reach native stopListening.',
      };
    }
  }

  return webFallbackStatus({
    emergencyStopped: true,
    backgroundWakeWordState: 'stopped',
    lastStopReason: 'app_emergency_stop',
    message:
      'Emergency stop complete. Microphone released and auto-restart prevented.',
  });
}

export async function syncNativeListeningState(
  listening: boolean,
): Promise<AssistantServiceStatus | null> {
  if (!isNativeAndroidPlatform()) return null;
  try {
    const payload = await NovaAssistantServiceNative.setListeningState({ listening });
    return normalizeStatus(payload, 'android');
  } catch {
    return null;
  }
}

export async function subscribeToServiceStatus(
  onStatus: (status: AssistantServiceStatus) => void,
): Promise<() => void> {
  if (!isNativeAndroidPlatform()) {
    return () => {};
  }
  try {
    const handle = await NovaAssistantServiceNative.addListener(
      'assistantStatusChanged',
      (data) => onStatus(normalizeStatus(data, 'android')),
    );
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function openAssistantAppSettings(): Promise<boolean> {
  if (!isNativeAndroidPlatform()) return false;
  try {
    const res = await NovaAssistantServiceNative.openAppSettings();
    return Boolean(res.opened);
  } catch {
    return false;
  }
}
