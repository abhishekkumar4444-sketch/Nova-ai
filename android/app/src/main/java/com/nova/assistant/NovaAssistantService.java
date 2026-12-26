package com.nova.assistant;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.SpeechRecognizer;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.lang.ref.WeakReference;

/**
 * Part 4 + Part 5: Native Android Foreground Service with Emergency Stop Listening.
 *
 * Privacy & Lifecycle guarantees:
 * - Starts ONLY after explicit user action inside the app.
 * - Requires RECORD_AUDIO permission before calling startForeground with microphone type.
 * - Does NOT secretly record audio and does NOT auto-start after device reboot.
 * - Does NOT run continuous wake-word detection yet (scheduled for Parts 6-7).
 * - Persistent notification provides BOTH "Stop Listening" (emergency cutoff) and "Stop Service".
 * - Uses secure FLAG_IMMUTABLE PendingIntents and START_NOT_STICKY so Android never silently restarts.
 * - Repeated stop requests are completely idempotent and safe.
 */
public class NovaAssistantService extends Service {

    public interface StatusListener {
        void onAssistantStatusChanged();
    }

    public static final String CHANNEL_ID = "nova_assistant_service_channel";
    public static final String CHANNEL_NAME = "NOVA Assistant Service";
    public static final String CHANNEL_DESCRIPTION =
        "Persistent notification shown while the NOVA Assistant foreground service is active.";

    public static final int NOTIFICATION_ID = 41001;

    public static final String ACTION_START = "com.nova.assistant.ACTION_START_ASSISTANT_SERVICE";
    public static final String ACTION_STOP = "com.nova.assistant.ACTION_STOP_ASSISTANT_SERVICE";
    public static final String ACTION_STOP_LISTENING = "com.nova.assistant.ACTION_STOP_LISTENING";
    public static final String ACTION_SET_LISTENING = "com.nova.assistant.ACTION_SET_LISTENING";
    public static final String EXTRA_LISTENING = "nova_extra_listening";

    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());
    private static final Object LOCK = new Object();

    private static volatile boolean running = false;
    private static volatile boolean listening = false;
    private static volatile boolean emergencyStopped = false;
    private static volatile long startedAtMs = 0L;
    private static volatile String lastStopReason = "";
    private static volatile String lastError = null;
    private static volatile WeakReference<SpeechRecognizer> activeRecognizerRef = new WeakReference<>(null);
    private static volatile WeakReference<StatusListener> statusListenerRef = new WeakReference<>(null);

    public static boolean isRunning() {
        return running;
    }

    public static boolean isListening() {
        return listening;
    }

    public static boolean isEmergencyStopped() {
        return emergencyStopped;
    }

    public static long getStartedAtMs() {
        return startedAtMs;
    }

    public static String getLastStopReason() {
        return lastStopReason != null ? lastStopReason : "";
    }

    public static String getLastError() {
        return lastError;
    }

    public static void clearLastError() {
        lastError = null;
    }

    public static void setStatusListener(@Nullable StatusListener listener) {
        statusListenerRef = new WeakReference<>(listener);
    }

    public static void attachSpeechRecognizer(@Nullable SpeechRecognizer recognizer) {
        activeRecognizerRef = new WeakReference<>(recognizer);
    }

    public static boolean hasMicrophonePermission(Context context) {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * Immediately stops any active SpeechRecognizer, cancels pending main-thread callbacks,
     * prevents automatic microphone restart, and notifies listeners.
     * Completely safe to call repeatedly or while the app is minimized.
     */
    public static void performEmergencyStopListening(Context context, String reason) {
        synchronized (LOCK) {
            listening = false;
            emergencyStopped = true;
            lastStopReason = reason != null ? reason : "emergency_stop";
        }

        // Cancel any pending scheduled callbacks associated with listening.
        MAIN_HANDLER.removeCallbacksAndMessages(null);

        // Release native SpeechRecognizer safely on the main thread.
        MAIN_HANDLER.post(() -> {
            SpeechRecognizer recognizer = activeRecognizerRef.get();
            activeRecognizerRef = new WeakReference<>(null);
            if (recognizer != null) {
                try {
                    recognizer.stopListening();
                } catch (Exception ignored) {
                    // Ignore if already idle
                }
                try {
                    recognizer.cancel();
                } catch (Exception ignored) {
                    // Ignore if already cancelled
                }
                try {
                    recognizer.destroy();
                } catch (Exception ignored) {
                    // Ignore if already destroyed
                }
            }

            if (running && context != null) {
                updateNotificationSafe(context.getApplicationContext());
            }
            notifyStatusListener();
        });
    }

    /**
     * Explicitly updates listening status when the user taps Push-to-Talk inside the app.
     * Blocks setting listening=true if microphone permission is not granted.
     */
    public static boolean setListeningExplicitly(Context context, boolean active) {
        if (active) {
            if (!hasMicrophonePermission(context)) {
                lastError = "Microphone permission is required before listening.";
                notifyStatusListener();
                return false;
            }
            synchronized (LOCK) {
                listening = true;
                emergencyStopped = false;
                lastStopReason = "";
            }
        } else {
            synchronized (LOCK) {
                listening = false;
            }
        }

        if (running && context != null) {
            updateNotificationSafe(context.getApplicationContext());
        }
        notifyStatusListener();
        return true;
    }

    private static void notifyStatusListener() {
        MAIN_HANDLER.post(() -> {
            StatusListener listener = statusListenerRef.get();
            if (listener != null) {
                listener.onAssistantStatusChanged();
            }
        });
    }

    private static void updateNotificationSafe(Context context) {
        try {
            if (!NotificationHelper.hasNotificationPermission(context)) return;
            ensureChannel(context);
            Notification notification = buildOngoingNotification(context, listening, emergencyStopped);
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification);
        } catch (Exception ignored) {
            // Do not crash if notification cannot be posted
        }
    }

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;

        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        NotificationChannel existing = manager.getNotificationChannel(CHANNEL_ID);
        if (existing != null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription(CHANNEL_DESCRIPTION);
        channel.setShowBadge(false);
        channel.enableVibration(false);
        channel.enableLights(false);
        manager.createNotificationChannel(channel);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannel(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_STOP;

        if (ACTION_STOP_LISTENING.equals(action)) {
            // Emergency Stop Listening works even while the app is minimized.
            performEmergencyStopListening(this, "notification_stop_listening");
            if (!running) {
                stopAssistantForeground("service_not_running");
            }
            return START_NOT_STICKY;
        }

        if (ACTION_SET_LISTENING.equals(action)) {
            boolean requested = intent != null && intent.getBooleanExtra(EXTRA_LISTENING, false);
            setListeningExplicitly(this, requested);
            return START_NOT_STICKY;
        }

        if (ACTION_STOP.equals(action)) {
            stopAssistantForeground("notification_stop_service");
            return START_NOT_STICKY;
        }

        if (!ACTION_START.equals(action)) {
            stopAssistantForeground("invalid_action");
            return START_NOT_STICKY;
        }

        // Strict privacy guard: never enter microphone foreground state without permission.
        if (!hasMicrophonePermission(this)) {
            lastError = "Microphone permission is required before starting the assistant service.";
            stopAssistantForeground("permission_denied");
            return START_NOT_STICKY;
        }

        try {
            synchronized (LOCK) {
                listening = false;
                emergencyStopped = false;
                lastStopReason = "";
            }

            Notification notification = buildOngoingNotification(this, false, false);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }

            running = true;
            startedAtMs = System.currentTimeMillis();
            lastError = null;
            notifyStatusListener();
        } catch (SecurityException se) {
            lastError = "Android denied starting the microphone foreground service: " + se.getMessage();
            stopAssistantForeground("security_exception");
        } catch (IllegalStateException ise) {
            // Covers ForegroundServiceStartNotAllowedException on Android 12+ (API 31+)
            lastError = "Android blocked starting this service from the background. Open NOVA and tap Start again.";
            stopAssistantForeground("background_restricted");
        } catch (Exception e) {
            lastError = "Unable to start assistant service: " + e.getMessage();
            stopAssistantForeground("start_failed");
        }

        // Never allow silent OS restart of microphone service.
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        performEmergencyStopListening(this, lastStopReason.isEmpty() ? "service_destroyed" : lastStopReason);
        running = false;
        startedAtMs = 0L;
        NotificationManagerCompat.from(this).cancel(NOTIFICATION_ID);
        notifyStatusListener();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void stopAssistantForeground(String reason) {
        performEmergencyStopListening(this, reason);
        running = false;
        startedAtMs = 0L;

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {
            // Safe for repeated stop requests
        }
        NotificationManagerCompat.from(this).cancel(NOTIFICATION_ID);
        notifyStatusListener();
        stopSelf();
    }

    private static Notification buildOngoingNotification(
        Context context,
        boolean isListeningNow,
        boolean wasEmergencyStopped
    ) {
        ensureChannel(context);

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            NOTIFICATION_ID,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopListeningIntent = new Intent(context, NovaAssistantService.class);
        stopListeningIntent.setAction(ACTION_STOP_LISTENING);
        PendingIntent stopListeningPendingIntent = PendingIntent.getService(
            context,
            NOTIFICATION_ID + 2,
            stopListeningIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopServiceIntent = new Intent(context, NovaAssistantService.class);
        stopServiceIntent.setAction(ACTION_STOP);
        PendingIntent stopServicePendingIntent = PendingIntent.getService(
            context,
            NOTIFICATION_ID + 1,
            stopServiceIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String title;
        String shortText;
        String bigText;

        if (isListeningNow) {
            title = "NOVA Assistant · Listening";
            shortText = "Microphone active. Tap Stop Listening to cut off audio immediately.";
            bigText = "NOVA is actively listening for your command. Tap Stop Listening to release " +
                "the microphone right away, or Stop Service to close the foreground service.";
        } else if (wasEmergencyStopped) {
            title = "NOVA Assistant · Listening Stopped";
            shortText = "Emergency stop triggered. Microphone released · no auto-restart.";
            bigText = "Listening was stopped and microphone resources were released. NOVA will " +
                "not restart listening until you tap the microphone inside the app.";
        } else {
            title = "NOVA Assistant Active";
            shortText = "Standby · No hidden recording or wake-word yet.";
            bigText = "Microphone foreground service is active in standby. NOVA is NOT secretly " +
                "recording and wake-word detection is not enabled yet. Use the buttons below anytime.";
        }

        return new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(title)
            .setContentText(shortText)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(bigText))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(contentIntent)
            .addAction(
                android.R.drawable.ic_lock_silent_mode,
                "Stop Listening",
                stopListeningPendingIntent
            )
            .addAction(
                android.R.drawable.ic_media_pause,
                "Stop Service",
                stopServicePendingIntent
            )
            .build();
    }
}
