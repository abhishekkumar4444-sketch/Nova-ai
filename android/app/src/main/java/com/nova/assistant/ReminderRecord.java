package com.nova.assistant;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Data model representing a single scheduled alarm or reminder stored persistently
 * on device so BootReceiver and notification actions can restore or update it.
 */
public class ReminderRecord {
    public final String id;
    public final int alarmId;
    public final String title;
    public final String type; // "alarm" | "reminder"
    public final long triggerAt;
    public final boolean completed;
    public final long completedAt;
    public final int snoozedCount;
    public final long createdAt;

    public ReminderRecord(
        String id,
        int alarmId,
        String title,
        String type,
        long triggerAt,
        boolean completed,
        long completedAt,
        int snoozedCount,
        long createdAt
    ) {
        this.id = id;
        this.alarmId = alarmId;
        this.title = title;
        this.type = type != null ? type : "reminder";
        this.triggerAt = triggerAt;
        this.completed = completed;
        this.completedAt = completedAt;
        this.snoozedCount = snoozedCount;
        this.createdAt = createdAt;
    }

    public ReminderRecord withTriggerAt(long newTriggerAt, int newSnoozedCount) {
        return new ReminderRecord(
            id,
            alarmId,
            title,
            type,
            newTriggerAt,
            false,
            0L,
            newSnoozedCount,
            createdAt
        );
    }

    public ReminderRecord withCompleted(boolean isCompleted, long completedTimestamp) {
        return new ReminderRecord(
            id,
            alarmId,
            title,
            type,
            triggerAt,
            isCompleted,
            isCompleted ? completedTimestamp : 0L,
            snoozedCount,
            createdAt
        );
    }

    public JSONObject toJson() throws JSONException {
        JSONObject obj = new JSONObject();
        obj.put("id", id);
        obj.put("alarmId", alarmId);
        obj.put("title", title);
        obj.put("type", type);
        obj.put("triggerAt", triggerAt);
        obj.put("completed", completed);
        obj.put("completedAt", completedAt);
        obj.put("snoozedCount", snoozedCount);
        obj.put("createdAt", createdAt);
        return obj;
    }

    public static ReminderRecord fromJson(JSONObject obj) {
        if (obj == null) return null;
        String id = obj.optString("id", "");
        if (id.isEmpty()) return null;
        return new ReminderRecord(
            id,
            obj.optInt("alarmId", Math.abs(id.hashCode() % 1_000_000) + 1000),
            obj.optString("title", "NOVA Reminder"),
            obj.optString("type", "reminder"),
            obj.optLong("triggerAt", 0L),
            obj.optBoolean("completed", false),
            obj.optLong("completedAt", 0L),
            obj.optInt("snoozedCount", 0),
            obj.optLong("createdAt", System.currentTimeMillis())
        );
    }
}
