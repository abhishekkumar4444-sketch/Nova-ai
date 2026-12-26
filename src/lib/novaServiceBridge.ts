import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  AssistantServiceStatus,
  MicPermissionState,
  NotificationPermissionState,
} from '../types/nova';

interface NativeServicePayload {
  platform?: 'android' | 'web';
  active?: boolean;
  started?: boolean;
  stopped?: boolean;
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
  getServiceStatus(): Promise<NativeServicePayload>;
  openAppSettings(): Promise<{ opened: boolean }>;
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
  return {
    platform: payload.platform ?? fallbackPlatform,
    active: Boolean(payload.active),
    startedAt: typeof payload.startedAt === 'number' ? payload.startedAt : 0,
    sdkInt: payload.sdkInt,
    micPermission: payload.micPermission ?? 'prompt',
    notificationPermission: payload.notificationPermission ?? 'prompt',
    wakeWordSupported: false,
    recordingAudio: false,
    foregroundType: 'microphone',
    message: payload.message,
  };
}

export async function getAssistantServiceStatus(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.getServiceStatus();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        platform: 'android',
        active: false,
        startedAt: 0,
        micPermission: 'prompt',
        notificationPermission: 'prompt',
        wakeWordSupported: false,
        recordingAudio: false,
        foregroundType: 'microphone',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to read native service status.',
      };
    }
  }

  return {
    platform: 'web',
    active: false,
    startedAt: 0,
    micPermission: 'prompt',
    notificationPermission: 'unsupported',
    wakeWordSupported: false,
    recordingAudio: false,
    foregroundType: 'microphone',
  };
}

export async function startAssistantService(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.startService();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        platform: 'android',
        active: false,
        startedAt: 0,
        micPermission: 'prompt',
        notificationPermission: 'prompt',
        wakeWordSupported: false,
        recordingAudio: false,
        foregroundType: 'microphone',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to start the Android foreground service.',
      };
    }
  }

  return {
    platform: 'web',
    active: false,
    startedAt: 0,
    micPermission: 'prompt',
    notificationPermission: 'unsupported',
    wakeWordSupported: false,
    recordingAudio: false,
    foregroundType: 'microphone',
    message:
      'Web preview cannot start a native Android Foreground Service or persistent notification. Install the Android APK built by GitHub Actions to run it on-device.',
  };
}

export async function stopAssistantService(): Promise<AssistantServiceStatus> {
  if (isNativeAndroidPlatform()) {
    try {
      const payload = await NovaAssistantServiceNative.stopService();
      return normalizeStatus(payload, 'android');
    } catch (err) {
      return {
        platform: 'android',
        active: false,
        startedAt: 0,
        micPermission: 'prompt',
        notificationPermission: 'prompt',
        wakeWordSupported: false,
        recordingAudio: false,
        foregroundType: 'microphone',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to stop the Android foreground service.',
      };
    }
  }

  return {
    platform: 'web',
    active: false,
    startedAt: 0,
    micPermission: 'prompt',
    notificationPermission: 'unsupported',
    wakeWordSupported: false,
    recordingAudio: false,
    foregroundType: 'microphone',
    message: 'Service is inactive.',
  };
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
