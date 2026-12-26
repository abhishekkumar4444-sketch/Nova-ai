import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Code2,
  History,
  Mic,
  Settings,
  Square,
} from 'lucide-react';
import { AndroidCodeView } from './components/AndroidCodeView';
import { AssistantView } from './components/AssistantView';
import { HistoryView } from './components/HistoryView';
import { NovaLogo } from './components/NovaLogo';
import { SettingsView } from './components/SettingsView';
import { useSpeechAssistant } from './hooks/useSpeechAssistant';
import { processNovaCommand, shouldRouteToGemini } from './lib/commandProcessor';
import {
  askNovaAi,
  buildRecentAiContext,
  fetchAiBackendStatus,
  getNovaApiTargetLabel,
  NovaAiClientError,
} from './lib/novaAiClient';
import {
  cancelNativeReminder,
  completeNativeReminder,
  fetchNativeReminders,
  formatReminderDateTime,
  generateUniqueAlarmId,
  getReminderPermissionStatus,
  isNativeAndroid,
  openExactAlarmSettings,
  requestReminderNotificationPermission,
  scheduleNativeReminder,
  sendTestNotification,
  snoozeNativeReminder,
  updateNativeReminder,
} from './lib/novaRemindersBridge';
import {
  getNativeListeningStatus,
  isNativeAndroidPlatform,
  openAssistantAppSettings,
  startAssistantService,
  startBackgroundWakeWord,
  stopAssistantService,
  stopBackgroundWakeWord,
  stopNativeListening,
  subscribeToServiceStatus,
  syncNativeListeningState,
} from './lib/novaServiceBridge';
import {
  getWakeWordStatus,
  playWakeWordChime,
  setWakeWordCommandActive,
  setWakeWordSensitivity,
  startWakeWord,
  stopWakeWord,
  subscribeToWakeWordEvents,
} from './lib/novaWakeWordBridge';
import {
  loadAlarms,
  loadHistory,
  loadSettings,
  loadTasks,
  saveAlarms,
  saveHistory,
  saveSettings,
  saveTasks,
} from './lib/storage';
import type {
  AiBackendStatus,
  AssistantServiceStatus,
  CommandHistoryItem,
  NavTab,
  NovaAlarm,
  NovaSettings,
  NovaTask,
  PendingConfirmation,
  ReminderPermissionStatus,
  WakeWordStatus,
} from './types/nova';

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'assistant', label: 'Assistant' },
  { id: 'history', label: 'History' },
  { id: 'android', label: 'Android Code' },
  { id: 'settings', label: 'Settings' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('assistant');
  const [settings, setSettings] = useState<NovaSettings>(() => loadSettings());
  const [history, setHistory] = useState<CommandHistoryItem[]>(() => loadHistory());
  const [tasks, setTasks] = useState<NovaTask[]>(() => loadTasks());
  const [alarms, setAlarms] = useState<NovaAlarm[]>(() => loadAlarms());
  const [latestEntry, setLatestEntry] = useState<CommandHistoryItem | null>(null);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmation | null>(null);
  const [notificationStatus, setNotificationStatus] =
    useState<ReminderPermissionStatus>({
      platform: isNativeAndroid() ? 'android' : 'web',
      notifications: 'prompt',
      exactAlarms: false,
    });
  const [notificationFeedback, setNotificationFeedback] = useState<string | null>(
    null,
  );
  const [serviceStatus, setServiceStatus] = useState<AssistantServiceStatus>({
    platform: isNativeAndroidPlatform() ? 'android' : 'web',
    active: false,
    listening: false,
    emergencyStopped: false,
    serviceState: 'idle',
    backgroundWakeWordEnabled: false,
    backgroundWakeWordState: 'stopped',
    audioOwner: 'none',
    deviceLocked: false,
    screenInteractive: true,
    appInForeground: true,
    foregroundFallbackActive: false,
    lastStopReason: '',
    startedAt: 0,
    micPermission: 'prompt',
    notificationPermission: isNativeAndroidPlatform() ? 'prompt' : 'unsupported',
    wakeWordSupported: false,
    recordingAudio: false,
    foregroundType: 'microphone',
    batteryExemptionRequested: false,
    accessibilityUsed: false,
  });
  const [serviceBusy, setServiceBusy] = useState(false);
  const [serviceFeedback, setServiceFeedback] = useState<string | null>(null);
  const [wakeWordStatus, setWakeWordStatus] = useState<WakeWordStatus>({
    platform: isNativeAndroidPlatform() ? 'android' : 'web',
    engine: 'sherpa-onnx-kws',
    wakePhrase: 'Hey NOVA',
    status: 'stopped',
    enabled: false,
    modelReady: false,
    missingFiles: [
      'encoder.int8.onnx (or encoder.onnx)',
      'decoder.onnx',
      'joiner.int8.onnx (or joiner.onnx)',
      'tokens.txt',
      'keywords.txt',
    ],
    sensitivity: 0.5,
    commandSessionActive: false,
    lastDetectionAt: 0,
    micPermission: 'prompt',
  });
  const [wakeWordBusy, setWakeWordBusy] = useState(false);
  const [wakeWordFeedback, setWakeWordFeedback] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<AiBackendStatus>(() => ({
    state: 'checking',
    configured: false,
    model: 'gemini-helium',
    rateLimitPerMinute: 20,
    requiresAuth: false,
    target: getNovaApiTargetLabel(),
  }));
  const [aiStatusChecking, setAiStatusChecking] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<{
    message: string;
    retryable: boolean;
    query: string;
  } | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiCancelledByUserRef = useRef(false);

  const refreshAiStatus = useCallback(async () => {
    setAiStatusChecking(true);
    try {
      const next = await fetchAiBackendStatus();
      setAiStatus(next);
    } finally {
      setAiStatusChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshAiStatus();
    const handleOnline = () => void refreshAiStatus();
    const handleOffline = () => {
      setAiStatus((prev) => ({
        ...prev,
        state: 'offline',
        configured: false,
        message: 'Device is offline. Local voice commands still work.',
      }));
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      aiAbortRef.current?.abort();
    };
  }, [refreshAiStatus]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  useEffect(() => {
    saveTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    saveAlarms(alarms);
  }, [alarms]);

  const syncNativeState = useCallback(async () => {
    const [status, svcStatus, wwStatus, nativeReminders] = await Promise.all([
      getReminderPermissionStatus(),
      getNativeListeningStatus(),
      getWakeWordStatus(),
      fetchNativeReminders(settings.language),
    ]);
    setNotificationStatus(status);
    setServiceStatus(svcStatus);
    setWakeWordStatus(wwStatus);

    if (nativeReminders) {
      setAlarms(nativeReminders);
    }
  }, [settings.language]);

  useEffect(() => {
    syncNativeState();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNativeState();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [syncNativeState]);

  const executeCommandRef = useRef<(text: string, source: 'voice' | 'text') => void>(
    () => {},
  );

  const handleFinalTranscript = useCallback((transcript: string) => {
    executeCommandRef.current(transcript, 'voice');
  }, []);

  const speech = useSpeechAssistant({
    settings,
    onFinalTranscript: handleFinalTranscript,
  });

  // Subscribe to live native Foreground Service / notification events (Stop Listening / Stop Service).
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void subscribeToServiceStatus((next) => {
      if (cancelled) return;
      setServiceStatus(next);
      if (next.emergencyStopped || !next.active) {
        if (next.emergencyStopped) {
          aiAbortRef.current?.abort();
          aiCancelledByUserRef.current = true;
          setAiLoading(false);
          speech.emergencyStop();
          setServiceFeedback(
            next.message ??
              'Emergency stop received from notification. Microphone released.',
          );
        }
      }
    }).then((unsub) => {
      if (cancelled) unsub();
      else cleanup = unsub;
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [speech.emergencyStop]);

  // Keep the persistent Android notification text synchronized with active Push-to-Talk listening.
  useEffect(() => {
    if (!serviceStatus.active) return;
    void syncNativeListeningState(speech.status === 'listening');
  }, [serviceStatus.active, speech.status]);

  // Prevent overlapping microphone sessions between wake-word engine and command recognition.
  useEffect(() => {
    void setWakeWordCommandActive(speech.status === 'listening');
  }, [speech.status]);

  const speechStatusRef = useRef(speech.status);
  useEffect(() => {
    speechStatusRef.current = speech.status;
  }, [speech.status]);

  // Subscribe to native wake-word detection and status events once.
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void subscribeToWakeWordEvents({
      onDetected: () => {
        if (cancelled) return;
        setActiveTab('assistant');
        setWakeWordFeedback('Detected “Hey NOVA” — starting command recognition.');
        if (speechStatusRef.current !== 'listening') {
          void speech.startListening();
        }
      },
      onStatusChanged: (next) => {
        if (cancelled) return;
        setWakeWordStatus(next);
        if (next.message) setWakeWordFeedback(next.message);
      },
    }).then((unsub) => {
      if (cancelled) unsub();
      else cleanup = unsub;
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [speech.startListening]);

  const showTransientNotificationFeedback = useCallback((msg: string) => {
    setNotificationFeedback(msg);
    window.setTimeout(() => {
      setNotificationFeedback((prev) => (prev === msg ? null : prev));
    }, 5000);
  }, []);

  const sendToGeminiAi = useCallback(
    async (query: string, source: 'voice' | 'text') => {
      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;
      aiCancelledByUserRef.current = false;

      setPendingConfirmation(null);
      setAiError(null);
      setAiLoading(true);
      speech.setStatus('processing');

      try {
        const recentContext = buildRecentAiContext(history, 8);
        const response = await askNovaAi({
          message: query,
          language: settings.language,
          history: recentContext,
          signal: controller.signal,
        });

        if (controller.signal.aborted || aiCancelledByUserRef.current) {
          return;
        }

        const aiEntry: CommandHistoryItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          transcript: query,
          reply: response.reply,
          kind: 'ai_chat',
          success: true,
          language: settings.language,
          timestamp: Date.now(),
          roadmapPart: 'Part 8',
          aiModel: response.model,
          source,
        };

        setLatestEntry(aiEntry);
        setHistory((prev) => [aiEntry, ...prev].slice(0, 60));
        setAiStatus((prev) => ({
          ...prev,
          state: 'connected',
          configured: true,
          model: response.model,
        }));
        speech.speak(response.reply, settings.language);
      } catch (err) {
        if (
          (err instanceof DOMException && err.name === 'AbortError') ||
          aiCancelledByUserRef.current
        ) {
          speech.setStatus('idle');
          return;
        }

        const message =
          err instanceof NovaAiClientError
            ? err.message
            : 'Unable to reach Gemini AI right now. Please retry.';
        const retryable =
          err instanceof NovaAiClientError ? err.retryable : true;
        const code = err instanceof NovaAiClientError ? err.code : 'UNKNOWN';

        setAiError({ message, retryable, query });
        if (code === 'OFFLINE') {
          setAiStatus((prev) => ({ ...prev, state: 'offline', configured: false, message }));
        } else if (code === 'NOT_CONFIGURED') {
          setAiStatus((prev) => ({ ...prev, state: 'not-configured', configured: false, message }));
        } else if (code === 'NETWORK_ERROR') {
          setAiStatus((prev) => ({ ...prev, state: 'unreachable', configured: false, message }));
        }

        const errorEntry: CommandHistoryItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          transcript: query,
          reply: message,
          kind: 'ai_chat',
          success: false,
          aiError: true,
          language: settings.language,
          timestamp: Date.now(),
          roadmapPart: 'Part 8',
          source,
        };
        setLatestEntry(errorEntry);
        setHistory((prev) => [errorEntry, ...prev].slice(0, 60));
        speech.setStatus('idle');
      } finally {
        if (aiAbortRef.current === controller) {
          aiAbortRef.current = null;
          setAiLoading(false);
        }
      }
    },
    [history, settings.language, speech],
  );

  const executeCommand = useCallback(
    (rawText: string, source: 'voice' | 'text') => {
      const cleaned = rawText.trim();
      if (!cleaned) return;

      speech.setErrorMessage(null);
      setAiError(null);
      const result = processNovaCommand(cleaned, settings.language, {
        tasks,
        alarms,
      });

      // Route general questions to the secure server-side Gemini backend.
      if (shouldRouteToGemini(cleaned, result)) {
        setActiveTab('assistant');
        void sendToGeminiAi(cleaned, source);
        return;
      }

      if (result.addTask) {
        const nextTask: NovaTask = {
          id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: result.addTask.title,
          completed: false,
          createdAt: Date.now(),
        };
        setTasks((prev) => [nextTask, ...prev]);
      }

      if (result.completeTaskId) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === result.completeTaskId
              ? { ...t, completed: true, completedAt: Date.now() }
              : t,
          ),
        );
      }

      if (result.addAlarm) {
        const alarmId = generateUniqueAlarmId();
        const nextAlarm: NovaAlarm = {
          id: `alarm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          alarmId,
          ...result.addAlarm,
          completed: false,
          snoozedCount: 0,
          createdAt: Date.now(),
        };
        setAlarms((prev) => [nextAlarm, ...prev]);
        void scheduleNativeReminder(nextAlarm).then((outcome) => {
          if (!outcome.scheduled && outcome.error) {
            showTransientNotificationFeedback(outcome.error);
          } else {
            setAlarms((prev) =>
              prev.map((item) =>
                item.id === nextAlarm.id
                  ? {
                      ...item,
                      alarmId: outcome.alarmId,
                      exactScheduled: outcome.exact,
                    }
                  : item,
              ),
            );
            if (isNativeAndroid() && !outcome.exact) {
              showTransientNotificationFeedback(
                'Reminder scheduled with inexact timing. Enable exact alarms for minute-level accuracy.',
              );
            }
          }
        });
      }

      if (result.cancelReminderId) {
        const target = alarms.find((a) => a.id === result.cancelReminderId);
        setAlarms((prev) => prev.filter((a) => a.id !== result.cancelReminderId));
        void cancelNativeReminder(result.cancelReminderId, target?.alarmId);
      }

      if (result.confirmation) {
        setPendingConfirmation({
          id: `confirm-${Date.now()}`,
          ...result.confirmation,
        });
      } else {
        setPendingConfirmation(null);
      }

      const entry: CommandHistoryItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        transcript: cleaned,
        reply: result.reply,
        kind: result.kind,
        success: result.success,
        language: settings.language,
        timestamp: Date.now(),
        actionLabel: result.actionLabel,
        actionUrl: result.actionUrl,
        androidIntent: result.androidIntent,
        roadmapPart: result.roadmapPart,
        source,
      };

      setLatestEntry(entry);
      setHistory((prev) => [entry, ...prev].slice(0, 60));
      setActiveTab('assistant');
      speech.speak(result.reply, settings.language);
    },
    [
      alarms,
      sendToGeminiAi,
      settings.language,
      showTransientNotificationFeedback,
      speech,
      tasks,
    ],
  );

  useEffect(() => {
    executeCommandRef.current = executeCommand;
  }, [executeCommand]);

  const handleConfirmAction = () => {
    if (!pendingConfirmation) return;
    let reply = 'Action confirmed.';

    if (pendingConfirmation.actionType === 'clear_tasks') {
      setTasks([]);
      reply =
        settings.language === 'hi-IN'
          ? 'सभी टास्क हटा दिए गए।'
          : settings.language === 'en-IN'
            ? 'Saare tasks delete kar diye gaye.'
            : 'All tasks have been deleted.';
    } else if (pendingConfirmation.actionType === 'clear_alarms') {
      alarms.forEach((alarm) => {
        void cancelNativeReminder(alarm.id, alarm.alarmId);
      });
      setAlarms([]);
      reply =
        settings.language === 'hi-IN'
          ? 'सभी अलार्म और रिमाइंडर हटा दिए गए।'
          : settings.language === 'en-IN'
            ? 'Saare alarms aur reminders hata diye gaye.'
            : 'All alarms and reminders have been cancelled.';
    } else if (pendingConfirmation.actionType === 'call') {
      reply =
        settings.language === 'hi-IN'
          ? 'कॉल की पुष्टि हो गई। एंड्रॉइड ऐप में डायलर खुलेगा।'
          : settings.language === 'en-IN'
            ? 'Call confirmed. Native Android app mein ACTION_DIAL dialer khulega.'
            : 'Call confirmed. On Android, this opens the dialer for you to place the call.';
    } else if (pendingConfirmation.actionType === 'message') {
      reply =
        settings.language === 'hi-IN'
          ? 'मैसेज ड्राफ्ट की पुष्टि हो गई। एंड्रॉइड ऐप में मैसेज ऐप खुलेगा।'
          : settings.language === 'en-IN'
            ? 'Message confirmed. Native Android app mein message draft open hoga.'
            : 'Message draft confirmed. On Android, this opens your messaging app.';
    }

    setPendingConfirmation(null);
    setLatestEntry((prev) =>
      prev ? { ...prev, reply, success: true } : null,
    );
    speech.speak(reply, settings.language);
  };

  const handleCancelConfirmation = () => {
    setPendingConfirmation(null);
    const reply =
      settings.language === 'hi-IN'
        ? 'एक्शन रद्द कर दिया गया।'
        : settings.language === 'en-IN'
          ? 'Action cancel kar diya gaya.'
          : 'Action cancelled.';
    speech.speak(reply, settings.language);
  };

  const handleAddTaskDirect = (title: string) => {
    setTasks((prev) => [
      {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        completed: false,
        createdAt: Date.now(),
      },
      ...prev,
    ]);
  };

  const handleToggleTask = (id: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              completed: !t.completed,
              completedAt: !t.completed ? Date.now() : undefined,
            }
          : t,
      ),
    );
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleUpdateAlarm = (id: string, title: string, triggerAt: number) => {
    const existing = alarms.find((a) => a.id === id);
    if (!existing) return;
    const updated: NovaAlarm = {
      ...existing,
      label: title,
      triggerAt,
      timeDisplay: formatReminderDateTime(triggerAt, settings.language),
      completed: false,
      completedAt: undefined,
    };
    setAlarms((prev) => prev.map((a) => (a.id === id ? updated : a)));
    void updateNativeReminder(updated).then((outcome) => {
      if (!outcome.scheduled && outcome.error) {
        showTransientNotificationFeedback(outcome.error);
      } else {
        showTransientNotificationFeedback(
          `Updated “${title}” for ${updated.timeDisplay}.`,
        );
      }
    });
  };

  const handleToggleAlarmComplete = (id: string) => {
    const existing = alarms.find((a) => a.id === id);
    if (!existing) return;
    const nextCompleted = !existing.completed;
    setAlarms((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              completed: nextCompleted,
              completedAt: nextCompleted ? Date.now() : undefined,
            }
          : a,
      ),
    );
    void completeNativeReminder(id, nextCompleted);
  };

  const handleSnoozeAlarm = (id: string) => {
    const existing = alarms.find((a) => a.id === id);
    if (!existing) return;
    void snoozeNativeReminder(id, 10).then((res) => {
      const nextTriggerAt = res.triggerAt;
      const nextDisplay = formatReminderDateTime(nextTriggerAt, settings.language);
      setAlarms((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                triggerAt: nextTriggerAt,
                timeDisplay: nextDisplay,
                completed: false,
                completedAt: undefined,
                snoozedCount: res.snoozedCount ?? (a.snoozedCount ?? 0) + 1,
                exactScheduled: res.exact,
              }
            : a,
        ),
      );
      showTransientNotificationFeedback(
        `Snoozed “${existing.label}” by 10 minutes (${nextDisplay}).`,
      );
    });
  };

  const handleDeleteAlarm = (id: string) => {
    const target = alarms.find((a) => a.id === id);
    setAlarms((prev) => prev.filter((a) => a.id !== id));
    void cancelNativeReminder(id, target?.alarmId);
  };

  const handleRequestNotificationPermission = () => {
    void requestReminderNotificationPermission().then((res) => {
      setNotificationStatus((prev) => ({
        ...prev,
        notifications: res.notifications,
        exactAlarms: res.exactAlarms,
      }));
      showTransientNotificationFeedback(
        res.notifications === 'granted'
          ? 'Notifications enabled.'
          : 'Notification permission not granted.',
      );
    });
  };

  const handleOpenExactAlarmSettings = () => {
    void openExactAlarmSettings().then((opened) => {
      if (opened) {
        showTransientNotificationFeedback(
          'Allow Alarms & Reminders in Android Settings, then return to NOVA.',
        );
      }
    });
  };

  const handleSendTestNotification = () => {
    void sendTestNotification().then((res) => {
      showTransientNotificationFeedback(
        res.sent
          ? 'Test notification sent.'
          : res.reason ?? 'Could not send test notification.',
      );
    });
  };

  const handleStartAssistantService = async () => {
    setServiceBusy(true);
    try {
      const next = await startAssistantService();
      setServiceStatus(next);
      setServiceFeedback(
        next.message ??
          (next.active
            ? 'NOVA Assistant Service is active. Persistent notification is visible with a Stop Service action.'
            : 'Service could not be started.'),
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const handleStopAssistantService = async () => {
    setServiceBusy(true);
    aiAbortRef.current?.abort();
    aiCancelledByUserRef.current = true;
    setAiLoading(false);
    speech.emergencyStop();
    try {
      const [next, nextWake] = await Promise.all([
        stopAssistantService(),
        stopWakeWord(),
      ]);
      setServiceStatus(next);
      setWakeWordStatus(nextWake);
      setServiceFeedback(
        next.message ?? 'NOVA Assistant Service stopped. Audio processing ended.',
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const handleEmergencyStopListening = async () => {
    // Immediately abort mic, SpeechRecognizer, TTS, wake-word, pending AI request, and callbacks.
    aiAbortRef.current?.abort();
    aiCancelledByUserRef.current = true;
    setAiLoading(false);
    speech.emergencyStop();
    setServiceBusy(true);
    try {
      const [next, nextWake] = await Promise.all([
        stopNativeListening(),
        stopWakeWord(),
      ]);
      setServiceStatus(next);
      setWakeWordStatus(nextWake);
      setServiceFeedback(
        next.message ??
          'Emergency stop complete. Microphone released and auto-restart disabled.',
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const handleToggleBackgroundWakeWord = async (nextEnabled: boolean) => {
    setServiceBusy(true);
    try {
      const next = nextEnabled
        ? await startBackgroundWakeWord()
        : await stopBackgroundWakeWord();
      setServiceStatus(next);
      setServiceFeedback(
        next.message ??
          (nextEnabled
            ? next.backgroundWakeWordState === 'wake_word_active'
              ? 'Background “Hey NOVA” wake-word monitoring is active with a visible microphone notification.'
              : 'Background wake-word monitoring could not be started.'
            : 'Background wake-word monitoring stopped.'),
      );
      if (isNativeAndroidPlatform()) {
        const ww = await getWakeWordStatus();
        setWakeWordStatus(ww);
      }
    } finally {
      setServiceBusy(false);
    }
  };

  const handleToggleWakeWord = async (nextEnabled: boolean) => {
    setWakeWordBusy(true);
    try {
      const res = nextEnabled ? await startWakeWord() : await stopWakeWord();
      setWakeWordStatus(res);
      setWakeWordFeedback(res.message ?? null);
    } finally {
      setWakeWordBusy(false);
    }
  };

  const handleWakeWordSensitivityChange = (value: number) => {
    setWakeWordStatus((prev) => ({ ...prev, sensitivity: value }));
    void setWakeWordSensitivity(value).then((next) => {
      setWakeWordStatus(next);
    });
  };

  const handleTestWakeWordChime = () => {
    void playWakeWordChime();
    setWakeWordFeedback('Played acknowledgement chime.');
  };

  const handleManualMicFallback = () => {
    setActiveTab('assistant');
    void speech.startListening();
  };

  const handleOpenAppSettings = () => {
    void openAssistantAppSettings().then((opened) => {
      if (opened) {
        setServiceFeedback(
          'Allow Microphone and Notification permissions in Android Settings, then return to NOVA.',
        );
      }
    });
  };

  const isActiveAudio =
    speech.status === 'listening' ||
    speech.status === 'responding' ||
    speech.status === 'processing';

  const displayStatus = pendingConfirmation
    ? 'awaiting-confirmation'
    : speech.status;

  const handleMicToggle = () => {
    if (speech.status === 'listening') {
      speech.stopListening();
    } else if (speech.status === 'responding') {
      speech.stopAll();
    } else {
      speech.startListening();
    }
  };

  const handleUpdateSettings = (patch: Partial<NovaSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleReplayReply = (item: CommandHistoryItem) => {
    speech.speak(item.reply, item.language);
  };

  const handleTestVoice = () => {
    const sample =
      settings.language === 'hi-IN'
        ? 'नमस्ते, मैं नोवा हूँ। आपकी आवाज़ सेटिंग तैयार है।'
        : settings.language === 'en-IN'
          ? 'Namaste, main NOVA hoon. Aapki voice setting ready hai.'
          : 'Hello, I am NOVA. Your speech output is ready.';
    speech.speak(sample, settings.language);
  };

  const handleDeleteHistoryItem = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
    setLatestEntry((prev) => (prev?.id === id ? null : prev));
  };

  const handleClearHistory = () => {
    setHistory([]);
    setLatestEntry(null);
  };

  const renderMobileIcon = (id: NavTab) => {
    if (id === 'assistant') return <Mic className="w-5 h-5" />;
    if (id === 'history') return <History className="w-5 h-5" />;
    if (id === 'android') return <Code2 className="w-5 h-5" />;
    return <Settings className="w-5 h-5" />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100 transition-colors duration-200">
      <header className="sticky top-0 z-30 h-16 bg-slate-50/90 dark:bg-[#0B0F17]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('assistant')}
            className="flex items-center gap-2.5 text-lg font-display font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-lg"
          >
            <NovaLogo className="w-7 h-7" />
            <span>NOVA</span>
          </button>

          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium"
            aria-label="Primary navigation"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-sm ${
                    active
                      ? 'border-sky-500 text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void handleEmergencyStopListening()}
              disabled={
                !isActiveAudio &&
                !serviceStatus.listening &&
                !serviceStatus.backgroundWakeWordEnabled &&
                serviceStatus.audioOwner === 'none'
              }
              className={`min-h-[38px] px-4 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                isActiveAudio ||
                serviceStatus.listening ||
                serviceStatus.backgroundWakeWordEnabled ||
                serviceStatus.audioOwner !== 'none'
                  ? 'bg-red-600 hover:bg-red-500 text-white'
                  : 'bg-slate-200/80 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 cursor-default'
              }`}
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop audio</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-24 md:pb-12">
        {activeTab === 'assistant' && (
          <AssistantView
            status={displayStatus}
            permission={speech.permission}
            language={settings.language}
            theme={settings.theme}
            speechSupported={speech.speechSupported}
            ttsSupported={speech.ttsSupported}
            interimTranscript={speech.interimTranscript}
            errorMessage={speech.errorMessage}
            latestEntry={latestEntry}
            recentHistory={history.slice(0, 4)}
            tasks={tasks}
            alarms={alarms}
            notificationStatus={notificationStatus}
            notificationFeedback={notificationFeedback}
            serviceStatus={serviceStatus}
            serviceBusy={serviceBusy}
            serviceFeedback={serviceFeedback}
            aiStatus={aiStatus}
            aiStatusChecking={aiStatusChecking}
            aiLoading={aiLoading}
            aiError={aiError}
            pendingConfirmation={pendingConfirmation}
            sampleWaveform={speech.sampleWaveform}
            onMicToggle={handleMicToggle}
            onSubmitText={(text) => executeCommand(text, 'text')}
            onReplayReply={handleReplayReply}
            onStopSpeaking={speech.stopSpeaking}
            onRetryAi={(query) => void sendToGeminiAi(query, 'text')}
            onRefreshAiStatus={() => void refreshAiStatus()}
            onRequestPermission={speech.requestPermission}
            onLanguageChange={(language) => handleUpdateSettings({ language })}
            onConfirmAction={handleConfirmAction}
            onCancelConfirmation={handleCancelConfirmation}
            onAddTask={handleAddTaskDirect}
            onToggleTask={handleToggleTask}
            onDeleteTask={handleDeleteTask}
            onUpdateAlarm={handleUpdateAlarm}
            onToggleAlarmComplete={handleToggleAlarmComplete}
            onSnoozeAlarm={handleSnoozeAlarm}
            onDeleteAlarm={handleDeleteAlarm}
            onRequestNotificationPermission={handleRequestNotificationPermission}
            onOpenExactAlarmSettings={handleOpenExactAlarmSettings}
            onSendTestNotification={handleSendTestNotification}
            onStartService={handleStartAssistantService}
            onStopService={handleStopAssistantService}
            onEmergencyStop={() => void handleEmergencyStopListening()}
            onToggleBackgroundWakeWord={(enabled) =>
              void handleToggleBackgroundWakeWord(enabled)
            }
            onManualMicFallback={handleManualMicFallback}
            onOpenAppSettings={handleOpenAppSettings}
            onOpenHistory={() => setActiveTab('history')}
            onOpenAndroid={() => setActiveTab('android')}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            history={history}
            ttsSupported={speech.ttsSupported}
            onReplayReply={handleReplayReply}
            onRerunCommand={(cmd) => executeCommand(cmd, 'text')}
            onDeleteItem={handleDeleteHistoryItem}
            onClearAll={handleClearHistory}
            onGoToAssistant={() => setActiveTab('assistant')}
          />
        )}

        {activeTab === 'android' && <AndroidCodeView />}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            permission={speech.permission}
            voices={speech.voices}
            ttsSupported={speech.ttsSupported}
            serviceStatus={serviceStatus}
            isListeningNow={speech.status === 'listening'}
            serviceBusy={serviceBusy}
            serviceFeedback={serviceFeedback}
            wakeWordStatus={wakeWordStatus}
            wakeWordBusy={wakeWordBusy}
            wakeWordFeedback={wakeWordFeedback}
            aiStatus={aiStatus}
            aiStatusChecking={aiStatusChecking}
            onRefreshAiStatus={() => void refreshAiStatus()}
            onUpdateSettings={handleUpdateSettings}
            onTestVoice={handleTestVoice}
            onRequestPermission={speech.requestPermission}
            onStartService={handleStartAssistantService}
            onStopService={handleStopAssistantService}
            onEmergencyStop={() => void handleEmergencyStopListening()}
            onToggleBackgroundWakeWord={(enabled) =>
              void handleToggleBackgroundWakeWord(enabled)
            }
            onOpenAppSettings={handleOpenAppSettings}
            onToggleWakeWord={(enabled) => void handleToggleWakeWord(enabled)}
            onWakeWordSensitivityChange={handleWakeWordSensitivityChange}
            onTestWakeWordChime={handleTestWakeWordChime}
            onManualMicFallback={handleManualMicFallback}
          />
        )}
      </main>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {renderMobileIcon(item.id)}
              <span className="truncate max-w-[76px]">
                {item.id === 'android' ? 'Android' : item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
