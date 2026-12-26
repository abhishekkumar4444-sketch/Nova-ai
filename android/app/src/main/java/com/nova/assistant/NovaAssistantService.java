package com.nova.assistant;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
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
 * Part 4 + Part 5 + Part 7: Native Android Foreground Service with Emergency Stop,
 * Background Wake-Word Integration, Screen/Lock-Screen Awareness, and Memory Protection.
 *
 * Privacy & Android Compatibility guarantees:
 * - Starts ONLY after explicit user action inside the app.
 * - Requires RECORD_AUDIO permission before calling startForeground with microphone type.
 * - Never auto-starts microphone or wake-word after device boot (BootReceiver untouched).
 * - Uses single-owner AudioSessionController so only ONE component uses the mic at a time.
 * - Never bypasses Android lock-screen privacy: posts a safe "Tap to speak" fallback
 *   notification when minimized, screen-off, or locked.
 * - Does NOT request unnecessary battery optimization exemptions or accessibility services.
 * - Uses secure FLAG_IMMUTABLE PendingIntents and START_NOT_STICKY.
 */
public class NovaAssistantService extends Service {

    public interface StatusListener {
        void onAssistantStatusChanged();
    }

    public static final String CHANNEL_ID = "nova_assistant_service_channel";
    public static final String CHANNEL_NAME = "NOVA Assistant Service";
    public static final String CHANNEL_DESCRIPTION =
        "Persistent notification shown while the NOVA Assistant foreground service is active.";

    public static final String FALLBACK_CHANNEL_ID = "nova_foreground_fallback_channel";
    public static final String FALLBACK_CHANNEL_NAME = "NOVA Wake Prompts";

    public static final int NOTIFICATION_ID = 41001;
    public static final int FALLBACK_NOTIFICATION_ID = 41002;

    public static final String ACTION_START = "com.nova.assistant.ACTION_START_ASSISTANT_SERVICE";
    public static final String ACTION_STOP = "com.nova.assistant.ACTION_STOP_ASSISTANT_SERVICE";
    public static final String ACTION_STOP_LISTENING = "com.nova.assistant.ACTION_STOP_LISTENING";
    public static final String ACTION_SET_LISTENING = "com.nova.assistant.ACTION_SET_LISTENING";
    public static final String ACTION_START_BG_WAKE_WORD = "com.nova.assistant.ACTION_START_BG_WAKE_WORD";
    public static final String ACTION_STOP_BG_WAKE_WORD = "com.nova.assistant.ACTION_STOP_BG_WAKE_WORD";
    public static final String EXTRA_LISTENING = "nova_extra_listening";

    public static final String STATE_WAKE_WORD_ACTIVE = "wake_word_active";
    public static final String STATE_COMMAND_LISTENING = "command_listening";
    public static final String STATE_STOPPED = "stopped";
    public static final String STATE_ERROR = "error";

    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());
    private static final Object LOCK = new Object();

    private static volatile boolean running = false;
    private static volatile boolean listening = false;
    private static volatile boolean backgroundWakeWordEnabled = false;
    private static volatile boolean emergencyStopped = false;
    private static volatile long startedAtMs = 0L;
    private static volatile String lastStopReason = "";
    private static volatile String lastError = null;
    private static volatile WeakReference<SpeechRecognizer> activeRecognizerRef = new WeakReference<>(null);
    private static volatile WeakReference<StatusListener> statusListenerRef = new WeakReference<>(null);

    private BroadcastReceiver screenStateReceiver = null;

    public static boolean isRunning() {
        return running;
    }

    public static boolean isListening() {
        return listening;
    }

    public static boolean isBackgroundWakeWordEnabled() {
        return backgroundWakeWordEnabled;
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

    public static String resolveBackgroundWakeWordState() {
        if (listening || AudioSessionController.OWNER_COMMAND.equals(AudioSessionController.getActiveOwner())) {
            return STATE_COMMAND_LISTENING;
        }
        if (backgroundWakeWordEnabled && WakeWordManager.STATUS_LISTENING.equals(WakeWordManager.getStatus())) {
            return STATE_WAKE_WORD_ACTIVE;
        }
        if (lastError != null && !lastError.isEmpty() && !emergencyStopped && !running) {
            return STATE_ERROR;
        }
        if (WakeWordManager.STATUS_ERROR.equals(WakeWordManager.getStatus()) && backgroundWakeWordEnabled) {
            return STATE_ERROR;
        }
        return STATE_STOPPED;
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
     * Posts a safe foreground fallback notification when "Hey NOVA" fires while the app
     * is minimized, screen-off, or locked. Never bypasses Android lock-screen privacy.
     */
    public static void postForegroundFallbackPrompt(Context context, String phrase) {
        if (context == null) return;
        AudioSessionController.setForegroundFallbackActive(true);
        try {
            if (!NotificationHelper.hasNotificationPermission(context)) {
                notifyStatusListener();
                return;
            }
            ensureChannels(context);

            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                FALLBACK_NOTIFICATION_ID,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Notification notification = new NotificationCompat.Builder(context, FALLBACK_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle(phrase + " heard — Tap to speak")
                .setContentText("Unlock or open NOVA to start command recognition safely.")
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)
                .build();

            NotificationManagerCompat.from(context).notify(FALLBACK_NOTIFICATION_ID, notification);
        } catch (Exception ignored) {
            // Safe fallback
        }
        notifyStatusListener();
    }

    public static void clearForegroundFallbackPrompt(Context context) {
        AudioSessionController.setForegroundFallbackActive(false);
        if (context != null) {
            try {
                NotificationManagerCompat.from(context).cancel(FALLBACK_NOTIFICATION_ID);
            } catch (Exception ignored) {
                // Ignore
            }
        }
    }

    /**
     * Immediately stops wake-word, active SpeechRecognizer, audio sessions, and callbacks.
     * Prevents automatic restart and notifies the frontend. Safe for repeated calls.
     */
    public static void performEmergencyStopListening(Context context, String reason) {
        synchronized (LOCK) {
            listening = false;
            backgroundWakeWordEnabled = false;
            emergencyStopped = true;
            lastStopReason = reason != null ? reason : "emergency_stop";
        }

        WakeWordManager.stopImmediately(
            context,
            "Emergency stop triggered. Wake-word and microphone released."
        );
        AudioSessionController.forceReleaseAll();
        clearForegroundFallbackPrompt(context);

        MAIN_HANDLER.removeCallbacksAndMessages(null);

        MAIN_HANDLER.post(() -> {
            SpeechRecognizer recognizer = activeRecognizerRef.get();
            activeRecognizerRef = new WeakReference<>(null);
            if (recognizer != null) {
                try { recognizer.stopListening(); } catch (Exception ignored) {}
                try { recognizer.cancel(); } catch (Exception ignored) {}
                try { recognizer.destroy(); } catch (Exception ignored) {}
            }

            if (running && context != null) {
                updateNotificationSafe(context.getApplicationContext());
            }
            notifyStatusListener();
        });
    }

    public static boolean setListeningExplicitly(Context context, boolean active) {
        if (active) {
            if (!hasMicrophonePermission(context)) {
                lastError = "Microphone permission is required before listening.";
                notifyStatusListener();
                return false;
            }
            clearForegroundFallbackPrompt(context);
            synchronized (LOCK) {
                listening = true;
                emergencyStopped = false;
                lastStopReason = "";
            }
            // Ensures wake-word yields mic before command recognition owns it.
            WakeWordManager.setCommandSessionActive(context, true);
        } else {
            synchronized (LOCK) {
                listening = false;
            }
            WakeWordManager.setCommandSessionActive(context, false);
        }

        if (running && context != null) {
            updateNotificationSafe(context.getApplicationContext());
        }
        notifyStatusListener();
        return true;
    }

    public static void refreshNotificationIfRunning(Context context) {
        if (running && context != null) {
            updateNotificationSafe(context.getApplicationContext());
        }
        notifyStatusListener();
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
            ensureChannels(context);
            Notification notification = buildOngoingNotification(
                context,
                listening,
                backgroundWakeWordEnabled && WakeWordManager.STATUS_LISTENING.equals(WakeWordManager.getStatus()),
                emergencyStopped,
                AudioSessionController.isDeviceLocked(context)
            );
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification);
        } catch (Exception ignored) {
            // Safe notification update
        }
    }

    public static void ensureChannel(Context context) {
        ensureChannels(context);
    }

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;

        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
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

        if (manager.getNotificationChannel(FALLBACK_CHANNEL_ID) == null) {
            NotificationChannel fallback = new NotificationChannel(
                FALLBACK_CHANNEL_ID,
                FALLBACK_CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            );
            fallback.setDescription("Prompts to open NOVA when background command capture is restricted.");
            manager.createNotificationChannel(fallback);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannels(this);
        registerScreenReceiver();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_STOP;

        if (ACTION_STOP_LISTENING.equals(action)) {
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

        if (ACTION_STOP_BG_WAKE_WORD.equals(action)) {
            synchronized (LOCK) {
                backgroundWakeWordEnabled = false;
            }
            WakeWordManager.stopImmediately(this, "Background wake-word turned off.");
            updateNotificationSafe(this);
            notifyStatusListener();
            return START_NOT_STICKY;
        }

        if (ACTION_STOP.equals(action)) {
            stopAssistantForeground("notification_stop_service");
            return START_NOT_STICKY;
        }

        if (ACTION_START_BG_WAKE_WORD.equals(action)) {
            handleStartBackgroundWakeWord();
            return START_NOT_STICKY;
        }

        if (!ACTION_START.equals(action)) {
            stopAssistantForeground("invalid_action");
            return START_NOT_STICKY;
        }

        if (!ensureForegroundReady()) {
            return START_NOT_STICKY;
        }

        synchronized (LOCK) {
            listening = false;
            emergencyStopped = false;
            lastStopReason = "";
        }
        updateNotificationSafe(this);
        notifyStatusListener();
        return START_NOT_STICKY;
    }

    private void handleStartBackgroundWakeWord() {
        if (!hasMicrophonePermission(this)) {
            lastError = "Microphone permission is required for background wake-word detection.";
            backgroundWakeWordEnabled = false;
            stopAssistantForeground("permission_denied");
            return;
        }

        WakeWordConfig.ModelInspection inspection = WakeWordConfig.inspectModels(this);
        if (!inspection.modelReady) {
            lastError = inspection.detail;
            backgroundWakeWordEnabled = false;
            updateNotificationSafe(this);
            notifyStatusListener();
            if (!running) {
                stopAssistantForeground("model_missing");
            }
            return;
        }

        if (!ensureForegroundReady()) {
            backgroundWakeWordEnabled = false;
            return;
        }

        synchronized (LOCK) {
            emergencyStopped = false;
            lastStopReason = "";
            lastError = null;
            backgroundWakeWordEnabled = true;
        }

        boolean started = WakeWordManager.start(this);
        if (!started) {
            backgroundWakeWordEnabled = false;
            lastError = WakeWordManager.getLastMessage();
        }
        updateNotificationSafe(this);
        notifyStatusListener();
    }

    private boolean ensureForegroundReady() {
        if (!hasMicrophonePermission(this)) {
            lastError = "Microphone permission is required before starting the assistant service.";
            stopAssistantForeground("permission_denied");
            return false;
        }

        try {
            Notification notification = buildOngoingNotification(
                this,
                listening,
                backgroundWakeWordEnabled,
                false,
                AudioSessionController.isDeviceLocked(this)
            );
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
            if (startedAtMs == 0L) {
                startedAtMs = System.currentTimeMillis();
            }
            lastError = null;
            return true;
        } catch (SecurityException se) {
            lastError = "Android denied starting the microphone foreground service: " + se.getMessage();
            stopAssistantForeground("security_exception");
            return false;
        } catch (IllegalStateException ise) {
            lastError = "Android 12+ blocked starting this service from the background. Open NOVA and tap Start again.";
            stopAssistantForeground("background_restricted");
            return false;
        } catch (Exception e) {
            lastError = "Unable to start assistant service: " + e.getMessage();
            stopAssistantForeground("start_failed");
            return false;
        }
    }

    private void registerScreenReceiver() {
        if (screenStateReceiver != null) return;
        screenStateReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null || intent.getAction() == null) return;
                // Update notification text honestly when screen turns off or device unlocks.
                updateNotificationSafe(context);
                notifyStatusListener();
            }
        };
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(screenStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(screenStateReceiver, filter);
            }
        } catch (Exception ignored) {
            screenStateReceiver = null;
        }
    }

    private void unregisterScreenReceiver() {
        if (screenStateReceiver == null) return;
        try {
            unregisterReceiver(screenStateReceiver);
        } catch (Exception ignored) {
            // Already unregistered
        }
        screenStateReceiver = null;
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL && backgroundWakeWordEnabled) {
            // Release audio processing gracefully under extreme memory pressure.
            lastError = "Background wake-word paused due to low device memory.";
            backgroundWakeWordEnabled = false;
            WakeWordManager.stopImmediately(this, lastError);
            updateNotificationSafe(this);
            notifyStatusListener();
        }
    }

    @Override
    public void onLowMemory() {
        super.onLowMemory();
        if (backgroundWakeWordEnabled) {
            lastError = "Background wake-word paused due to low device memory.";
            backgroundWakeWordEnabled = false;
            WakeWordManager.stopImmediately(this, lastError);
            updateNotificationSafe(this);
            notifyStatusListener();
        }
    }

    @Override
    public void onDestroy() {
        unregisterScreenReceiver();
        performEmergencyStopListening(this, lastStopReason.isEmpty() ? "service_destroyed" : lastStopReason);
        running = false;
        startedAtMs = 0L;
        NotificationManagerCompat.from(this).cancel(NOTIFICATION_ID);
        clearForegroundFallbackPrompt(this);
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
        backgroundWakeWordEnabled = false;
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
        clearForegroundFallbackPrompt(this);
        notifyStatusListener();
        stopSelf();
    }

    private static Notification buildOngoingNotification(
        Context context,
        boolean isListeningNow,
        boolean isWakeWordActive,
        boolean wasEmergencyStopped,
        boolean isLocked
    ) {
        ensureChannels(context);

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
            title = "NOVA · Command Listening";
            shortText = "Microphone active for command capture. Tap Stop Listening to cut off immediately.";
            bigText = "NOVA is capturing your voice command. Tap Stop Listening to release " +
                "the microphone immediately, or Stop Service to shut down.";
        } else if (isWakeWordActive) {
            title = isLocked ? "NOVA · Wake Word Active (Locked)" : "NOVA · Wake Word Active";
            shortText = isLocked
                ? "Screen locked — detections prompt you to unlock before commands run."
                : "Offline wake-word active. Tap Stop Listening anytime.";
            bigText = "Background wake-word detection is active inside the foreground service. " +
                "NOVA never bypasses the lock screen and pauses wake-word before command capture.";
        } else if (wasEmergencyStopped) {
            title = "NOVA · Stopped";
            shortText = "Emergency stop active. Microphone released · no auto-restart.";
            bigText = "All audio processing stopped and microphone resources were released. " +
                "NOVA will not restart listening until you tap Start or the microphone button.";
        } else {
            title = "NOVA Assistant Active";
            shortText = "Standby · Background wake-word off or awaiting offline model.";
            bigText = "Foreground service is running in standby. No hidden recording occurs, " +
                "and background wake-word only runs when a compatible Part 6 model is bundled.";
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
