package com.nova.assistant;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Dedicated Android notification channel manager and builder for NOVA reminders
 * with Snooze (+10 min) and Complete notification actions.
 */
public final class NotificationHelper {
    public static final String CHANNEL_ID = "nova_reminders_channel";
    public static final String CHANNEL_NAME = "NOVA Reminders";
    public static final String CHANNEL_DESCRIPTION = "Scheduled reminders and alarms from NOVA AI";

    public static final String EXTRA_REMINDER_ID = "nova_reminder_id";
    public static final String EXTRA_ALARM_ID = "nova_alarm_id";
    public static final String EXTRA_TITLE = "nova_reminder_title";
    public static final String EXTRA_TYPE = "nova_reminder_type";
    public static final String EXTRA_IS_TEST = "nova_is_test_notification";

    public static final int TEST_NOTIFICATION_ID = 999901;

    private NotificationHelper() {}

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
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription(CHANNEL_DESCRIPTION);
        channel.enableVibration(true);
        channel.enableLights(true);

        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        AudioAttributes audioAttrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(soundUri, audioAttrs);

        manager.createNotificationChannel(channel);
    }

    public static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            boolean granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;
            if (!granted) return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    public static void showReminderNotification(Context context, ReminderRecord record) {
        if (!hasNotificationPermission(context)) return;
        ensureChannel(context);

        String timeText = new SimpleDateFormat("EEE, d MMM · hh:mm a", new Locale("en", "IN"))
            .format(new Date(record.triggerAt));
        String header = "alarm".equalsIgnoreCase(record.type) ? "NOVA Alarm" : "NOVA Reminder";

        postNotification(
            context,
            record.alarmId,
            record.id,
            header,
            record.title,
            timeText,
            record.type,
            false
        );
    }

    public static boolean showTestNotification(Context context) {
        if (!hasNotificationPermission(context)) return false;
        ensureChannel(context);

        String nowText = new SimpleDateFormat("hh:mm a", new Locale("en", "IN")).format(new Date());
        postNotification(
            context,
            TEST_NOTIFICATION_ID,
            "test-notification",
            "NOVA AI Test",
            "Reminder notifications are working.",
            "Sent at " + nowText + " · Tap Snooze or Complete to test actions.",
            "reminder",
            true
        );
        return true;
    }

    public static void cancelNotification(Context context, int notificationId) {
        NotificationManagerCompat.from(context).cancel(notificationId);
    }

    private static void postNotification(
        Context context,
        int notificationId,
        String reminderId,
        String headerTitle,
        String bodyTitle,
        String subText,
        String type,
        boolean isTest
    ) {
        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            notificationId,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent snoozeIntent = new Intent(context, ReminderActionReceiver.class);
        snoozeIntent.setAction(ReminderActionReceiver.ACTION_SNOOZE);
        snoozeIntent.putExtra(EXTRA_REMINDER_ID, reminderId);
        snoozeIntent.putExtra(EXTRA_ALARM_ID, notificationId);
        snoozeIntent.putExtra(EXTRA_TITLE, bodyTitle);
        snoozeIntent.putExtra(EXTRA_TYPE, type);
        snoozeIntent.putExtra(EXTRA_IS_TEST, isTest);
        PendingIntent snoozePendingIntent = PendingIntent.getBroadcast(
            context,
            notificationId * 10 + 1,
            snoozeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent completeIntent = new Intent(context, ReminderActionReceiver.class);
        completeIntent.setAction(ReminderActionReceiver.ACTION_COMPLETE);
        completeIntent.putExtra(EXTRA_REMINDER_ID, reminderId);
        completeIntent.putExtra(EXTRA_ALARM_ID, notificationId);
        completeIntent.putExtra(EXTRA_IS_TEST, isTest);
        PendingIntent completePendingIntent = PendingIntent.getBroadcast(
            context,
            notificationId * 10 + 2,
            completeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(headerTitle + ": " + bodyTitle)
            .setContentText(subText)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(bodyTitle + "\n" + subText))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(contentIntent)
            .addAction(android.R.drawable.ic_popup_reminder, "Snooze 10m", snoozePendingIntent)
            .addAction(android.R.drawable.checkbox_on_background, "Complete", completePendingIntent);

        NotificationManagerCompat.from(context).notify(notificationId, builder.build());
    }
}
