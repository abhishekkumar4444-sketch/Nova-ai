package com.nova.assistant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Triggered by AlarmManager even when the NOVA app is closed.
 * Verifies the reminder is still active and incomplete before showing a notification
 * to prevent duplicate or stale alerts.
 */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;

        String reminderId = intent.getStringExtra(NotificationHelper.EXTRA_REMINDER_ID);
        int alarmId = intent.getIntExtra(NotificationHelper.EXTRA_ALARM_ID, -1);

        ReminderRecord stored = null;
        if (reminderId != null && !reminderId.isEmpty()) {
            stored = ReminderRepository.getById(context, reminderId);
        }
        if (stored == null && alarmId > 0) {
            stored = ReminderRepository.getByAlarmId(context, alarmId);
        }

        // Ignore cancelled, deleted, or already completed reminders.
        if (stored == null || stored.completed) {
            return;
        }

        NotificationHelper.showReminderNotification(context, stored);
    }
}
