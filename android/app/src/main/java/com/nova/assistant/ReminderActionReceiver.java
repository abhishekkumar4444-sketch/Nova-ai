package com.nova.assistant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;

/**
 * Handles Snooze (+10 minutes) and Complete action buttons directly from Android
 * notifications without requiring the user to open the app first.
 */
public class ReminderActionReceiver extends BroadcastReceiver {
    public static final String ACTION_SNOOZE = "com.nova.assistant.ACTION_REMINDER_SNOOZE";
    public static final String ACTION_COMPLETE = "com.nova.assistant.ACTION_REMINDER_COMPLETE";
    public static final long SNOOZE_DURATION_MS = 10L * 60L * 1000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;

        String action = intent.getAction();
        String reminderId = intent.getStringExtra(NotificationHelper.EXTRA_REMINDER_ID);
        int alarmId = intent.getIntExtra(NotificationHelper.EXTRA_ALARM_ID, -1);
        boolean isTest = intent.getBooleanExtra(NotificationHelper.EXTRA_IS_TEST, false);

        if (alarmId > 0) {
            NotificationHelper.cancelNotification(context, alarmId);
        }

        if (isTest) {
            if (ACTION_SNOOZE.equals(action)) {
                Toast.makeText(context, "Test Snooze action received (+10m).", Toast.LENGTH_SHORT).show();
            } else if (ACTION_COMPLETE.equals(action)) {
                Toast.makeText(context, "Test Complete action received.", Toast.LENGTH_SHORT).show();
            }
            return;
        }

        if (reminderId == null || reminderId.isEmpty()) return;

        if (ACTION_SNOOZE.equals(action)) {
            ReminderRecord record = ReminderRepository.getById(context, reminderId);
            if (record == null) return;

            long nextTime = System.currentTimeMillis() + SNOOZE_DURATION_MS;
            ReminderRecord snoozed = record.withTriggerAt(nextTime, record.snoozedCount + 1);
            ReminderRepository.upsert(context, snoozed);
            AlarmScheduler.schedule(context, snoozed);
            Toast.makeText(context, "Snoozed for 10 minutes.", Toast.LENGTH_SHORT).show();
        } else if (ACTION_COMPLETE.equals(action)) {
            ReminderRecord updated = ReminderRepository.markCompleted(context, reminderId, true);
            if (updated != null) {
                AlarmScheduler.cancel(context, updated.alarmId, updated.id);
            } else if (alarmId > 0) {
                AlarmScheduler.cancel(context, alarmId, reminderId);
            }
            Toast.makeText(context, "Reminder marked completed.", Toast.LENGTH_SHORT).show();
        }
    }
}
