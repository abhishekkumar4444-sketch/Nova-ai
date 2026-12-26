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
import android.os.IBinder;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * Part 4: Native Android Foreground Service for NOVA AI.
 *
 * Privacy & Lifecycle guarantees:
 * - Starts ONLY after explicit user action inside the app.
 * - Requires RECORD_AUDIO permission before calling startForeground with microphone type.
 * - Does NOT secretly record audio and does NOT auto-start after device reboot.
 * - Does NOT run continuous wake-word detection yet (scheduled for Parts 6-7).
 * - Displays an ongoing notification with a direct Stop Service button.
 * - Uses START_NOT_STICKY so Android does not silently restart the service after killing it.
 */
public class NovaAssistantService extends Service {

    public static final String CHANNEL_ID = "nova_assistant_service_channel";
    public static final String CHANNEL_NAME = "NOVA Assistant Service";
    public static final String CHANNEL_DESCRIPTION =
        "Persistent notification shown while the NOVA Assistant foreground service is active.";

    public static final int NOTIFICATION_ID = 41001;

    public static final String ACTION_START = "com.nova.assistant.ACTION_START_ASSISTANT_SERVICE";
    public static final String ACTION_STOP = "com.nova.assistant.ACTION_STOP_ASSISTANT_SERVICE";

    private static volatile boolean running = false;
    private static volatile long startedAtMs = 0L;
    private static volatile String lastError = null;

    public static boolean isRunning() {
        return running;
    }

    public static long getStartedAtMs() {
        return startedAtMs;
    }

    public static String getLastError() {
        return lastError;
    }

    public static void clearLastError() {
        lastError = null;
    }

    public static boolean hasMicrophonePermission(Context context) {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED;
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

        if (ACTION_STOP.equals(action)) {
            stopAssistantForeground();
            return START_NOT_STICKY;
        }

        if (!ACTION_START.equals(action)) {
            stopAssistantForeground();
            return START_NOT_STICKY;
        }

        // Strict privacy guard: never enter microphone foreground state without permission.
        if (!hasMicrophonePermission(this)) {
            lastError = "Microphone permission is required before starting the assistant service.";
            stopAssistantForeground();
            return START_NOT_STICKY;
        }

        try {
            Notification notification = buildOngoingNotification();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                );
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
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
        } catch (SecurityException se) {
            lastError = "Android denied starting the microphone foreground service: " + se.getMessage();
            stopAssistantForeground();
        } catch (IllegalStateException ise) {
            // Covers ForegroundServiceStartNotAllowedException on Android 12+ (API 31+)
            lastError = "Android blocked starting this service from the background. Open NOVA and tap Start again.";
            stopAssistantForeground();
        } catch (Exception e) {
            lastError = "Unable to start assistant service: " + e.getMessage();
            stopAssistantForeground();
        }

        // Never allow silent OS restart of microphone service.
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        startedAtMs = 0L;
        NotificationManagerCompat.from(this).cancel(NOTIFICATION_ID);
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void stopAssistantForeground() {
        running = false;
        startedAtMs = 0L;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        NotificationManagerCompat.from(this).cancel(NOTIFICATION_ID);
        stopSelf();
    }

    private Notification buildOngoingNotification() {
        ensureChannel(this);

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            NOTIFICATION_ID,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, NovaAssistantService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPendingIntent = PendingIntent.getService(
            this,
            NOTIFICATION_ID + 1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("NOVA Assistant Active")
            .setContentText("Microphone service standby · No hidden recording or wake word yet.")
            .setStyle(
                new NotificationCompat.BigTextStyle().bigText(
                    "Microphone foreground service is active. NOVA is NOT secretly recording " +
                    "and wake-word detection is not enabled yet. Tap Stop to end the service."
                )
            )
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(contentIntent)
            .addAction(
                android.R.drawable.ic_media_pause,
                "Stop Service",
                stopPendingIntent
            )
            .build();
    }
}
