package com.nova.assistant;

import android.content.Context;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.Nullable;

import java.lang.ref.WeakReference;

/**
 * Coordinates the native "Hey NOVA" wake-word lifecycle:
 * - Verifies RECORD_AUDIO permission and offline model presence before starting.
 * - Prevents overlapping microphone sessions with command recognition (SpeechRecognizer).
 * - Debounces rapid/repeated detections with a cooldown window.
 * - Plays a clean acknowledgement chime via ToneGenerator when triggered.
 * - Releases all audio resources immediately on stop or Part 5 Emergency Stop.
 * - Never auto-starts from boot and never uses unrestricted SpeechRecognizer restarts.
 */
public final class WakeWordManager {

    public interface Listener {
        void onWakeWordDetected(String phrase, float confidence);
        void onWakeWordStatusChanged();
    }

    public static final String STATUS_READY = "ready";
    public static final String STATUS_LISTENING = "listening";
    public static final String STATUS_STOPPED = "stopped";
    public static final String STATUS_ERROR = "error";

    private static final long DETECTION_COOLDOWN_MS = 2500L;
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());
    private static final Object LOCK = new Object();

    private static volatile String status = STATUS_STOPPED;
    private static volatile String lastMessage = "";
    private static volatile boolean commandSessionActive = false;
    private static volatile long lastDetectionMs = 0L;
    private static volatile WakeWordEngine activeEngine = null;
    private static volatile WeakReference<Listener> listenerRef = new WeakReference<>(null);

    private WakeWordManager() {}

    public static void setListener(@Nullable Listener listener) {
        listenerRef = new WeakReference<>(listener);
    }

    public static void registerEngine(@Nullable WakeWordEngine engine) {
        synchronized (LOCK) {
            activeEngine = engine;
        }
    }

    public static String getStatus() {
        return status;
    }

    public static String getLastMessage() {
        return lastMessage != null ? lastMessage : "";
    }

    public static boolean isCommandSessionActive() {
        return commandSessionActive;
    }

    public static long getLastDetectionMs() {
        return lastDetectionMs;
    }

    public static boolean start(Context context) {
        if (context == null) return false;

        // Strict permission check — never activate microphone without explicit consent.
        if (!NovaAssistantService.hasMicrophonePermission(context)) {
            updateState(STATUS_ERROR, "Microphone permission is required for wake-word detection.");
            return false;
        }

        // Prevent overlapping microphone sessions while command recognition is active.
        if (commandSessionActive || NovaAssistantService.isListening()) {
            updateState(STATUS_READY, "Paused while command recognition is active to avoid overlapping microphone sessions.");
            return false;
        }

        WakeWordConfig.ModelInspection inspection = WakeWordConfig.inspectModels(context);
        if (!inspection.modelReady) {
            WakeWordConfig.setEnabled(context, false);
            AudioSessionController.release(AudioSessionController.OWNER_WAKE_WORD);
            updateState(STATUS_ERROR, inspection.detail);
            return false;
        }

        WakeWordEngine engine;
        synchronized (LOCK) {
            engine = activeEngine;
        }

        if (engine == null) {
            WakeWordConfig.setEnabled(context, false);
            AudioSessionController.release(AudioSessionController.OWNER_WAKE_WORD);
            updateState(
                STATUS_ERROR,
                "Model files found (" + inspection.engine + "), but the native AAR runtime binary is not linked in app/build.gradle yet."
            );
            return false;
        }

        if (!AudioSessionController.acquireForWakeWord(context)) {
            updateState(STATUS_READY, "Microphone currently busy or emergency stop active.");
            return false;
        }

        float sensitivity = WakeWordConfig.getSensitivity(context);
        boolean started = engine.start(context.getApplicationContext(), sensitivity, new WakeWordEngine.DetectionCallback() {
            @Override
            public void onWakeWordDetected(String phrase, float confidence) {
                handleDetection(context.getApplicationContext(), phrase, confidence);
            }

            @Override
            public void onEngineError(String message) {
                updateState(STATUS_ERROR, message != null ? message : "Wake-word engine error.");
            }
        });

        if (started) {
            WakeWordConfig.setEnabled(context, true);
            updateState(STATUS_LISTENING, "Listening offline for \"" + WakeWordConfig.WAKE_PHRASE + "\".");
        } else {
            AudioSessionController.release(AudioSessionController.OWNER_WAKE_WORD);
            WakeWordConfig.setEnabled(context, false);
            updateState(STATUS_ERROR, "Wake-word engine could not start. Use manual Push-to-Talk.");
        }
        return started;
    }

    public static void stopImmediately(Context context, String reason) {
        MAIN_HANDLER.removeCallbacksAndMessages(null);
        WakeWordEngine engine;
        synchronized (LOCK) {
            engine = activeEngine;
        }
        if (engine != null) {
            try {
                engine.stop();
            } catch (Exception ignored) {
                // Safe idempotent stop
            }
        }
        AudioSessionController.release(AudioSessionController.OWNER_WAKE_WORD);
        if (context != null) {
            WakeWordConfig.setEnabled(context, false);
        }
        updateState(STATUS_STOPPED, reason != null && !reason.isEmpty() ? reason : "Wake-word detection stopped.");
    }

    public static void setCommandSessionActive(Context context, boolean active) {
        synchronized (LOCK) {
            commandSessionActive = active;
        }

        WakeWordEngine engine;
        synchronized (LOCK) {
            engine = activeEngine;
        }

        if (active) {
            // Immediately pause wake-word engine to prevent overlapping microphone sessions.
            if (engine != null && engine.isRunning()) {
                try {
                    engine.stop();
                } catch (Exception ignored) {
                    // Ignore
                }
            }
            AudioSessionController.acquireForCommand(context);
            if (STATUS_LISTENING.equals(status)) {
                updateState(STATUS_READY, "Paused during command recognition.");
            }
        } else {
            AudioSessionController.release(AudioSessionController.OWNER_COMMAND);
            if (context != null && WakeWordConfig.isEnabled(context) && !NovaAssistantService.isEmergencyStopped()) {
                // Resume only if user left wake-word enabled AND no emergency stop occurred.
                WakeWordConfig.ModelInspection inspection = WakeWordConfig.inspectModels(context);
                if (inspection.modelReady && engine != null) {
                    start(context);
                }
            }
        }
    }

    public static void setSensitivity(Context context, float sensitivity) {
        float clamped = WakeWordConfig.clampSensitivity(sensitivity);
        if (context != null) {
            WakeWordConfig.setSensitivity(context, clamped);
        }
        WakeWordEngine engine;
        synchronized (LOCK) {
            engine = activeEngine;
        }
        if (engine != null) {
            try {
                engine.setSensitivity(clamped);
            } catch (Exception ignored) {
                // Ignore if engine does not support live adjustment
            }
        }
        notifyStatusChanged();
    }

    public static void playAcknowledgementChime() {
        new Thread(() -> {
            ToneGenerator tone = null;
            try {
                tone = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, 70);
                tone.startTone(ToneGenerator.TONE_PROP_ACK, 160);
                Thread.sleep(200L);
            } catch (Exception ignored) {
                // Chime is best-effort and must never crash the assistant
            } finally {
                if (tone != null) {
                    try {
                        tone.release();
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
            }
        }, "nova-ack-chime").start();
    }

    private static void handleDetection(Context context, String phrase, float confidence) {
        long now = System.currentTimeMillis();
        // Debounce repeated/false bursts and avoid overlapping command sessions.
        synchronized (LOCK) {
            if (commandSessionActive || NovaAssistantService.isEmergencyStopped()) {
                return;
            }
            if (now - lastDetectionMs < DETECTION_COOLDOWN_MS) {
                return;
            }
            lastDetectionMs = now;
        }

        // Release wake-word mic before handing off to command recognition.
        WakeWordEngine engine;
        synchronized (LOCK) {
            engine = activeEngine;
        }
        if (engine != null) {
            try {
                engine.stop();
            } catch (Exception ignored) {
                // Ignore
            }
        }
        AudioSessionController.release(AudioSessionController.OWNER_WAKE_WORD);

        playAcknowledgementChime();

        if (!AudioSessionController.isDirectCommandRecognitionPermitted(context)) {
            // Minimized, screen-off, or locked: post safe foreground fallback notification.
            NovaAssistantService.postForegroundFallbackPrompt(context, phrase);
            updateState(STATUS_READY, "Detected \"" + phrase + "\" while backgrounded — tap notification to speak.");
            return;
        }

        updateState(STATUS_READY, "Detected \"" + phrase + "\" — starting command recognition.");

        MAIN_HANDLER.post(() -> {
            Listener listener = listenerRef.get();
            if (listener != null) {
                listener.onWakeWordDetected(phrase, confidence);
            }
        });
    }

    private static void updateState(String nextStatus, String message) {
        status = nextStatus;
        lastMessage = message != null ? message : "";
        notifyStatusChanged();
    }

    private static void notifyStatusChanged() {
        MAIN_HANDLER.post(() -> {
            Listener listener = listenerRef.get();
            if (listener != null) {
                listener.onWakeWordStatusChanged();
            }
        });
    }
}
