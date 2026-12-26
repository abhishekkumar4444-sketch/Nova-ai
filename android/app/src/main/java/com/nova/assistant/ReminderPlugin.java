package com.nova.assistant;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;

import java.util.List;

/**
 * Custom Capacitor plugin exposing native Android AlarmManager scheduling,
 * notification permissions, exact alarm checks, Snooze/Complete, and persistence
 * to the NOVA AI web frontend.
 */
@CapacitorPlugin(
    name = "NovaReminders",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class ReminderPlugin extends Plugin {

    @Override
    public void load() {
        NotificationHelper.ensureChannel(getContext());
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("platform", "android");
        result.put("sdkInt", Build.VERSION.SDK_INT);
        result.put("exactAlarms", AlarmScheduler.canScheduleExactAlarms(getContext()));
        result.put("notifications", resolveNotificationState());
        call.resolve(result);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject result = new JSObject();
            result.put("notifications", NotificationHelper.hasNotificationPermission(getContext()) ? "granted" : "denied");
            result.put("exactAlarms", AlarmScheduler.canScheduleExactAlarms(getContext()));
            call.resolve(result);
            return;
        }

        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("notifications", "granted");
            result.put("exactAlarms", AlarmScheduler.canScheduleExactAlarms(getContext()));
            call.resolve(result);
            return;
        }

        requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("notifications", resolveNotificationState());
        result.put("exactAlarms", AlarmScheduler.canScheduleExactAlarms(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve(new JSObject().put("opened", true));
                return;
            } catch (Exception ignored) {
                // Fall back to app details settings below
            }
        }
        openAppSettingsInternal(call);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve(new JSObject().put("opened", true));
                return;
            } catch (Exception ignored) {
                // Fall back below
            }
        }
        openAppSettingsInternal(call);
    }

    @PluginMethod
    public void scheduleReminder(PluginCall call) {
        String id = call.getString("id");
        String title = call.getString("title", "NOVA Reminder");
        String type = call.getString("type", "reminder");
        Long triggerAt = call.getLong("triggerAt");
        Integer providedAlarmId = call.getInt("alarmId");

        if (id == null || id.trim().isEmpty()) {
            call.reject("Reminder id is required.");
            return;
        }
        if (triggerAt == null || triggerAt <= System.currentTimeMillis() + 500L) {
            call.reject("Reminder time must be in the future.");
            return;
        }

        ReminderRecord existing = ReminderRepository.getById(getContext(), id);
        int alarmId = (existing != null)
            ? existing.alarmId
            : (providedAlarmId != null && providedAlarmId > 0)
                ? providedAlarmId
                : ReminderRepository.nextUniqueAlarmId(getContext());

        // Cancel previous schedule for same ID to avoid duplicates.
        AlarmScheduler.cancel(getContext(), alarmId, id);

        ReminderRecord record = new ReminderRecord(
            id,
            alarmId,
            title != null && !title.trim().isEmpty() ? title.trim() : "NOVA Reminder",
            type != null ? type : "reminder",
            triggerAt,
            false,
            0L,
            existing != null ? existing.snoozedCount : 0,
            existing != null ? existing.createdAt : System.currentTimeMillis()
        );

        AlarmScheduler.ScheduleOutcome outcome = AlarmScheduler.schedule(getContext(), record);
        if (!outcome.scheduled) {
            call.reject(outcome.error != null ? outcome.error : "Could not schedule reminder.");
            return;
        }

        ReminderRepository.upsert(getContext(), record);
        JSObject result = new JSObject();
        result.put("scheduled", true);
        result.put("exact", outcome.exact);
        result.put("alarmId", alarmId);
        result.put("triggerAt", triggerAt);
        call.resolve(result);
    }

    @PluginMethod
    public void updateReminder(PluginCall call) {
        scheduleReminder(call);
    }

    @PluginMethod
    public void cancelReminder(PluginCall call) {
        String id = call.getString("id");
        Integer alarmIdParam = call.getInt("alarmId");

        ReminderRecord removed = (id != null && !id.isEmpty())
            ? ReminderRepository.deleteById(getContext(), id)
            : null;
        int alarmId = removed != null
            ? removed.alarmId
            : (alarmIdParam != null ? alarmIdParam : -1);

        if (alarmId > 0) {
            AlarmScheduler.cancel(getContext(), alarmId, id);
        }

        JSObject result = new JSObject();
        result.put("cancelled", true);
        call.resolve(result);
    }

    @PluginMethod
    public void completeReminder(PluginCall call) {
        String id = call.getString("id");
        boolean completed = Boolean.TRUE.equals(call.getBoolean("completed", true));
        if (id == null || id.isEmpty()) {
            call.reject("Reminder id is required.");
            return;
        }

        ReminderRecord updated = ReminderRepository.markCompleted(getContext(), id, completed);
        if (updated == null) {
            call.resolve(new JSObject().put("updated", false));
            return;
        }

        if (completed) {
            AlarmScheduler.cancel(getContext(), updated.alarmId, updated.id);
        } else if (updated.triggerAt > System.currentTimeMillis() + 500L) {
            AlarmScheduler.schedule(getContext(), updated);
        }

        call.resolve(new JSObject().put("updated", true).put("completed", completed));
    }

    @PluginMethod
    public void snoozeReminder(PluginCall call) {
        String id = call.getString("id");
        int minutes = call.getInt("minutes", 10);
        if (minutes <= 0 || minutes > 180) {
            minutes = 10;
        }
        if (id == null || id.isEmpty()) {
            call.reject("Reminder id is required.");
            return;
        }

        ReminderRecord record = ReminderRepository.getById(getContext(), id);
        if (record == null) {
            call.reject("Reminder not found.");
            return;
        }

        long nextTriggerAt = System.currentTimeMillis() + (minutes * 60L * 1000L);
        ReminderRecord snoozed = record.withTriggerAt(nextTriggerAt, record.snoozedCount + 1);
        AlarmScheduler.ScheduleOutcome outcome = AlarmScheduler.schedule(getContext(), snoozed);
        if (!outcome.scheduled) {
            call.reject("Could not snooze reminder.");
            return;
        }
        ReminderRepository.upsert(getContext(), snoozed);

        JSObject result = new JSObject();
        result.put("snoozed", true);
        result.put("exact", outcome.exact);
        result.put("triggerAt", nextTriggerAt);
        result.put("snoozedCount", snoozed.snoozedCount);
        call.resolve(result);
    }

    @PluginMethod
    public void getReminders(PluginCall call) {
        List<ReminderRecord> records = ReminderRepository.getAll(getContext());
        JSArray items = new JSArray();
        for (ReminderRecord record : records) {
            try {
                items.put(record.toJson());
            } catch (JSONException ignored) {
                // Skip malformed record
            }
        }
        JSObject result = new JSObject();
        result.put("reminders", items);
        call.resolve(result);
    }

    @PluginMethod
    public void sendTestNotification(PluginCall call) {
        boolean shown = NotificationHelper.showTestNotification(getContext());
        JSObject result = new JSObject();
        result.put("sent", shown);
        if (!shown) {
            result.put("reason", "Notification permission is not granted.");
        }
        call.resolve(result);
    }

    private String resolveNotificationState() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PermissionState state = getPermissionState("notifications");
            if (state == PermissionState.GRANTED) {
                return NotificationHelper.hasNotificationPermission(getContext()) ? "granted" : "denied";
            }
            if (state == PermissionState.DENIED) {
                return "denied";
            }
            return "prompt";
        }
        return NotificationHelper.hasNotificationPermission(getContext()) ? "granted" : "denied";
    }

    private void openAppSettingsInternal(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(new JSObject().put("opened", true));
        } catch (Exception e) {
            call.reject("Unable to open settings: " + e.getMessage());
        }
    }
}
