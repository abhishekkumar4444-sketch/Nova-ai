export type AssistantLanguage = 'en-IN' | 'hi-IN' | 'en-US';

export type AssistantStatus =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'responding'
  | 'awaiting-confirmation'
  | 'permission-needed'
  | 'error';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export type NotificationPermissionState =
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported';

export interface ReminderPermissionStatus {
  platform: 'android' | 'web';
  sdkInt?: number;
  notifications: NotificationPermissionState;
  exactAlarms: boolean;
}

export type BackgroundWakeWordState =
  | 'wake_word_active'
  | 'command_listening'
  | 'stopped'
  | 'error';

export type AudioOwner = 'none' | 'wake_word' | 'command';

export interface AssistantServiceStatus {
  platform: 'android' | 'web';
  active: boolean;
  listening: boolean;
  emergencyStopped: boolean;
  serviceState: 'idle' | 'listening' | 'service-active';
  backgroundWakeWordEnabled: boolean;
  backgroundWakeWordState: BackgroundWakeWordState;
  audioOwner: AudioOwner;
  deviceLocked: boolean;
  screenInteractive: boolean;
  appInForeground: boolean;
  foregroundFallbackActive: boolean;
  batteryExemptionRequested: boolean;
  accessibilityUsed: boolean;
  lastStopReason?: string;
  startedAt: number;
  sdkInt?: number;
  micPermission: MicPermissionState;
  notificationPermission: NotificationPermissionState;
  wakeWordSupported: boolean;
  recordingAudio: boolean;
  foregroundType: 'microphone';
  message?: string;
}

export type WakeWordStatusState = 'ready' | 'listening' | 'stopped' | 'error';

export interface WakeWordStatus {
  platform: 'android' | 'web';
  engine: 'sherpa-onnx-kws' | 'picovoice-porcupine';
  wakePhrase: string;
  status: WakeWordStatusState;
  enabled: boolean;
  modelReady: boolean;
  missingFiles: string[];
  sensitivity: number;
  commandSessionActive: boolean;
  lastDetectionAt: number;
  sdkInt?: number;
  micPermission: MicPermissionState;
  message?: string;
}

export type CommandKind =
  | 'open_url'
  | 'open_app'
  | 'time'
  | 'date'
  | 'alarm'
  | 'reminder'
  | 'reminder_list'
  | 'reminder_cancel'
  | 'task_add'
  | 'task_list'
  | 'task_complete'
  | 'sensitive_confirm'
  | 'greeting'
  | 'upcoming'
  | 'ai_chat'
  | 'help';

export type NavTab = 'assistant' | 'history' | 'android' | 'settings';

export interface NovaTask {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
  completedAt?: number;
}

export interface NovaAlarm {
  id: string;
  alarmId?: number;
  type: 'alarm' | 'reminder';
  label: string;
  timeDisplay: string;
  triggerAt: number;
  completed?: boolean;
  completedAt?: number;
  snoozedCount?: number;
  exactScheduled?: boolean;
  createdAt: number;
}

export type SensitiveActionType =
  | 'call'
  | 'message'
  | 'clear_tasks'
  | 'clear_alarms';

export interface PendingConfirmation {
  id: string;
  actionType: SensitiveActionType;
  title: string;
  description: string;
  confirmLabel: string;
  androidSnippet: string;
  actionUrl?: string;
}

export interface CommandContext {
  tasks: NovaTask[];
  alarms: NovaAlarm[];
  now?: Date;
}

export interface CommandResult {
  kind: CommandKind;
  success: boolean;
  reply: string;
  actionLabel?: string;
  actionUrl?: string;
  androidIntent?: string;
  roadmapPart?: string;
  addTask?: { title: string };
  completeTaskId?: string;
  addAlarm?: Omit<NovaAlarm, 'id' | 'createdAt'>;
  cancelReminderId?: string;
  confirmation?: Omit<PendingConfirmation, 'id'>;
}

export interface CommandHistoryItem {
  id: string;
  transcript: string;
  reply: string;
  kind: CommandKind;
  success?: boolean;
  language: AssistantLanguage;
  timestamp: number;
  actionLabel?: string;
  actionUrl?: string;
  androidIntent?: string;
  roadmapPart?: string;
  aiModel?: string;
  aiError?: boolean;
  source: 'voice' | 'text';
}

export type AiConnectionState =
  | 'checking'
  | 'connected'
  | 'not-configured'
  | 'offline'
  | 'unreachable';

export interface AiBackendStatus {
  state: AiConnectionState;
  configured: boolean;
  model: string;
  rateLimitPerMinute: number;
  requiresAuth: boolean;
  target: string;
  message?: string;
}

export interface AiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface NovaSettings {
  language: AssistantLanguage;
  theme: 'dark' | 'light';
  ttsEnabled: boolean;
  ttsRate: number;
  ttsPitch: number;
  voiceURI: string;
  autoScrollTranscript: boolean;
}

export type AndroidFileChangeStatus = 'new' | 'replaced' | 'unchanged';

export interface AndroidCodeFile {
  id: string;
  path: string;
  label: string;
  language: 'xml' | 'kotlin' | 'gradle';
  changeStatus: AndroidFileChangeStatus;
  summary: string;
  code: string;
  explanations: Array<{
    symbol: string;
    detail: string;
  }>;
}
