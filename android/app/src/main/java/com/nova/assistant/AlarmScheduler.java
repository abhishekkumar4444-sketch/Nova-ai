package com.nova.assistant;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import java.util.List;

/**
 * Schedules, updates, cancels, and restores alarms using Android AlarmManager.
 * Handles Android 12+ exact-alarm restrictions cleanly without throwing SecurityException.
 */
public final class AlarmScheduler {

    public static final class ScheduleOutcome {
        public final boolean scheduled;
        public final boolean exact;
        public final String error;

        public ScheduleOutcome(boolean scheduled, boolean exact, String error) {
            this.scheduled = scheduled;
            this.exact = exact;
            this.error = error;
        }
    }

    private AlarmScheduler() {}

    public static boolean canScheduleExactAlarms(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            return manager != null && manager.canScheduleExactAlarms();
        }
        return true;
    }

    public static ScheduleOutcome schedule(Context context, ReminderRecord record) {
        long now = System.currentTimeMillis();
        if (record == null || record.triggerAt <= now + 500L) {
            return new ScheduleOutcome(false, false, "Reminder time must be in the future.");
        }

        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return new ScheduleOutcome(false, false, "AlarmManager service unavailable.");
        }

        PendingIntent pendingIntent = buildAlarmPendingIntent(context, record);
        // Cancel any previous alarm with the same ID to prevent duplicates.
        alarmManager.cancel(pendingIntent);

        boolean exactUsed = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (alarmManager.canScheduleExactAlarms()) {
                    alarmManager.setExactAndAllowWhileIdle(
                        AlarmManager.RTC_WAKEUP,
                        record.triggerAt,
                        pendingIntent
                    );
                    exactUsed = true;
                } else {
                    alarmManager.setAndAllowWhileIdle(
                        AlarmManager.RTC_WAKEUP,
                        record.triggerAt,
                        pendingIntent
                    );
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    record.triggerAt,
                    pendingIntent
                );
                exactUsed = true;
            } else {
                alarmManager.setExact(
                    AlarmManager.RTC_WAKEUP,
                    record.triggerAt,
                    pendingIntent
                );
                exactUsed = true;
            }
            return new ScheduleOutcome(true, exactUsed, null);
        } catch (SecurityException se) {
            // Safe fallback if exact alarm permission was revoked mid-flight.
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setAndAllowWhileIdle(
                        AlarmManager.RTC_WAKEUP,
                        record.triggerAt,
                        pendingIntent
                    );
                } else {
                    alarmManager.set(AlarmManager.RTC_WAKEUP, record.triggerAt, pendingIntent);
                }
                return new ScheduleOutcome(true, false, null);
            } catch (Exception fallbackError) {
                return new ScheduleOutcome(false, false, fallbackError.getMessage());
            }
        } catch (Exception e) {
            return new ScheduleOutcome(false, false, e.getMessage());
        }
    }

    public static void cancel(Context context, int alarmId, String reminderId) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.putExtra(NotificationHelper.EXTRA_ALARM_ID, alarmId);
        if (reminderId != null) {
            intent.putExtra(NotificationHelper.EXTRA_REMINDER_ID, reminderId);
        }

        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            context,
            alarmId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        if (alarmManager != null) {
            alarmManager.cancel(pendingIntent);
        }
        pendingIntent.cancel();
        NotificationHelper.cancelNotification(context, alarmId);
    }

    public static int rescheduleAllPending(Context context) {
        long now = System.currentTimeMillis();
        List<ReminderRecord> futurePending = ReminderRepository.getPendingFuture(context, now);
        int restored = 0;
        for (ReminderRecord record : futurePending) {
            ScheduleOutcome outcome = schedule(context, record);
            if (outcome.scheduled) {
                restored++;
            }
        }
        return restored;
    }

    private static PendingIntent buildAlarmPendingIntent(Context context, ReminderRecord record) {
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.putExtra(NotificationHelper.EXTRA_REMINDER_ID, record.id);
        intent.putExtra(NotificationHelper.EXTRA_ALARM_ID, record.alarmId);
        intent.putExtra(NotificationHelper.EXTRA_TITLE, record.title);
        intent.putExtra(NotificationHelper.EXTRA_TYPE, record.type);

        return PendingIntent.getBroadcast(
            context,
            record.alarmId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
