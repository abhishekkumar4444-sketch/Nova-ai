package com.nova.assistant;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Persistent SharedPreferences store for native Android reminders.
 * Guarantees unique alarm IDs and safe upsert/complete/delete operations
 * even when triggered from BroadcastReceivers while the app UI is closed.
 */
public final class ReminderRepository {
    private static final String PREFS_NAME = "nova_native_reminders_prefs";
    private static final String KEY_REMINDERS = "reminders_json";
    private static final String KEY_NEXT_ALARM_ID = "next_alarm_id";
    private static final int INITIAL_ALARM_ID = 2000;
    private static final int MAX_RECORDS = 100;

    private ReminderRepository() {}

    private static SharedPreferences getPrefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized int nextUniqueAlarmId(Context context) {
        SharedPreferences prefs = getPrefs(context);
        int candidate = prefs.getInt(KEY_NEXT_ALARM_ID, INITIAL_ALARM_ID);
        if (candidate >= Integer.MAX_VALUE - 10) {
            candidate = INITIAL_ALARM_ID;
        }
        prefs.edit().putInt(KEY_NEXT_ALARM_ID, candidate + 1).apply();
        return candidate;
    }

    public static synchronized List<ReminderRecord> getAll(Context context) {
        String raw = getPrefs(context).getString(KEY_REMINDERS, "[]");
        List<ReminderRecord> list = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(raw != null ? raw : "[]");
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.optJSONObject(i);
                ReminderRecord record = ReminderRecord.fromJson(obj);
                if (record != null) {
                    list.add(record);
                }
            }
        } catch (JSONException ignored) {
            // Return empty list if stored JSON is corrupted
        }
        return list;
    }

    public static synchronized ReminderRecord getById(Context context, String id) {
        if (id == null || id.isEmpty()) return null;
        for (ReminderRecord record : getAll(context)) {
            if (id.equals(record.id)) {
                return record;
            }
        }
        return null;
    }

    public static synchronized ReminderRecord getByAlarmId(Context context, int alarmId) {
        for (ReminderRecord record : getAll(context)) {
            if (record.alarmId == alarmId) {
                return record;
            }
        }
        return null;
    }

    public static synchronized void upsert(Context context, ReminderRecord target) {
        List<ReminderRecord> current = getAll(context);
        List<ReminderRecord> updated = new ArrayList<>();
        updated.add(target);
        for (ReminderRecord existing : current) {
            if (!existing.id.equals(target.id) && existing.alarmId != target.alarmId) {
                updated.add(existing);
            }
            if (updated.size() >= MAX_RECORDS) break;
        }
        saveAll(context, updated);
    }

    public static synchronized ReminderRecord markCompleted(Context context, String id, boolean completed) {
        List<ReminderRecord> current = getAll(context);
        ReminderRecord updatedTarget = null;
        long now = System.currentTimeMillis();
        List<ReminderRecord> next = new ArrayList<>();
        for (ReminderRecord item : current) {
            if (item.id.equals(id)) {
                updatedTarget = item.withCompleted(completed, now);
                next.add(updatedTarget);
            } else {
                next.add(item);
            }
        }
        saveAll(context, next);
        return updatedTarget;
    }

    public static synchronized ReminderRecord deleteById(Context context, String id) {
        List<ReminderRecord> current = getAll(context);
        ReminderRecord removed = null;
        List<ReminderRecord> next = new ArrayList<>();
        for (ReminderRecord item : current) {
            if (item.id.equals(id)) {
                removed = item;
            } else {
                next.add(item);
            }
        }
        saveAll(context, next);
        return removed;
    }

    public static synchronized List<ReminderRecord> getPendingFuture(Context context, long nowMs) {
        List<ReminderRecord> pending = new ArrayList<>();
        for (ReminderRecord item : getAll(context)) {
            if (!item.completed && item.triggerAt > nowMs) {
                pending.add(item);
            }
        }
        return pending;
    }

    private static void saveAll(Context context, List<ReminderRecord> records) {
        JSONArray array = new JSONArray();
        for (ReminderRecord record : records) {
            try {
                array.put(record.toJson());
            } catch (JSONException ignored) {
                // Skip invalid entry
            }
        }
        getPrefs(context).edit().putString(KEY_REMINDERS, array.toString()).apply();
    }
}
