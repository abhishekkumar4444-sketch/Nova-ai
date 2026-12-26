import type { AndroidCodeFile } from '../types/nova';

export const ANDROID_PART1_FILES: AndroidCodeFile[] = [
  {
    id: 'manifest',
    path: 'app/src/main/AndroidManifest.xml',
    label: 'AndroidManifest.xml',
    language: 'xml',
    changeStatus: 'replaced',
    summary:
      'REPLACED for Part 2 — Adds SET_ALARM, Android 13+ POST_NOTIFICATIONS, <queries> for installed apps, and declares SettingsActivity. No background microphone or secret recording permissions.',
    code: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Microphone permission strictly for Push-to-Talk speech recognition -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" />

    <!-- Required for online speech recognition and web URLs -->
    <uses-permission android:name="android.permission.INTERNET" />

    <!-- Permitted Android Clock alarm permission (no secret exact alarm bypass) -->
    <uses-permission android:name="com.android.alarm.permission.SET_ALARM" />

    <!-- Required on Android 13+ (API 33+) only to show reminder notifications -->
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <!-- Android 11+ (API 30+) package visibility for launching permitted apps -->
    <queries>
        <intent>
            <action android:name="android.speech.RecognitionService" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.APP_CALCULATOR" />
        </intent>
        <package android:name="com.google.android.youtube" />
        <package android:name="com.android.chrome" />
        <package android:name="com.whatsapp" />
        <package android:name="com.google.android.calculator" />
        <package android:name="com.google.android.apps.maps" />
        <package android:name="com.google.android.deskclock" />
    </queries>

    <application
        android:allowBackup="false"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.Material3.DayNight.NoActionBar">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:screenOrientation="portrait">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <activity
            android:name=".SettingsActivity"
            android:exported="false"
            android:label="NOVA Settings"
            android:parentActivityName=".MainActivity" />

    </application>

</manifest>`,
    explanations: [
      {
        symbol: 'SET_ALARM & POST_NOTIFICATIONS',
        detail:
          'System Clock mein alarm set karne ke liye SET_ALARM aur Android 13+ phones par reminder notification dikhane ke liye POST_NOTIFICATIONS add ki gayi hai.',
      },
      {
        symbol: '<queries>',
        detail:
          'Android 11+ privacy restriction ki wajah se YouTube, Chrome, WhatsApp, Calculator aur Maps check karne ke liye yeh list zaroori hai.',
      },
      {
        symbol: 'SettingsActivity',
        detail:
          'Nayi language aur TTS voice settings screen ko safely register karta hai (exported="false").',
      },
    ],
  },
  {
    id: 'command-router',
    path: 'app/src/main/java/com/nova/assistant/CommandRouter.kt',
    label: 'CommandRouter.kt',
    language: 'kotlin',
    changeStatus: 'new',
    summary:
      'NEW for Part 2 — Modular Hindi, Hinglish, and English command router handling apps, search, time/date, alarms, reminders, tasks, and sensitive confirmation requests.',
    code: `package com.nova.assistant

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

enum class ActionType {
    NONE,
    OPEN_URL,
    OPEN_APP,
    SET_ALARM,
    SET_REMINDER,
    CONFIRM_CALL,
    CONFIRM_MESSAGE,
    CONFIRM_CLEAR_TASKS
}

data class NovaCommandResult(
    val success: Boolean,
    val reply: String,
    val actionType: ActionType = ActionType.NONE,
    val payload: String? = null,
    val extraHour: Int = -1,
    val extraMinute: Int = -1,
    val extraTriggerAtMs: Long = 0L
)

class CommandRouter(
    private val context: Context,
    private val taskStore: TaskStore
) {

    fun route(rawInput: String, lang: String): NovaCommandResult {
        val text = normalize(rawInput)
        if (text.isEmpty()) {
            return NovaCommandResult(false, "Koi command sunai nahi di. Phir se boliye.")
        }

        // Honest notice: wake-word is NOT active yet
        if (text.contains("wake word") || text.contains("background listen")) {
            return NovaCommandResult(
                false,
                "Background Hey NOVA wake-word abhi implemented nahi hai. Yeh native Foreground Service ke saath aage ke parts mein banega."
            )
        }

        // 1. Sensitive actions (ALWAYS require user confirmation)
        handleSensitive(text)?.let { return it }

        // 2. Tasks (add / list / complete)
        handleTasks(text)?.let { return it }

        // 3. Alarms & reminders
        handleAlarmOrReminder(text)?.let { return it }

        // 4. Web search & Google
        handleSearch(rawInput.trim(), text)?.let { return it }

        // 5. Installed apps
        handleApps(text)?.let { return it }

        // 6. Time & date
        handleTimeAndDate(text, lang)?.let { return it }

        return NovaCommandResult(
            false,
            "Yeh command samajh nahi aayi. Try karein: Calculator kholo, Kal subah 7 baje alarm lagao, Add task buy milk, ya Aaj ke tasks batao."
        )
    }

    private fun normalize(input: String): String {
        val devDigits = mapOf(
            '०' to '0', '१' to '1', '२' to '2', '३' to '3', '४' to '4',
            '५' to '5', '६' to '6', '७' to '7', '८' to '8', '९' to '9'
        )
        val ascii = input.map { devDigits[it] ?: it }.joinToString("")
        return ascii.trim()
            .lowercase(Locale.getDefault())
            .replace(Regex("^(hey nova|ok nova|nova|please|zara|हे नोवा)\\s+"), "")
            .replace(Regex("[,।!?]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun handleSensitive(text: String): NovaCommandResult? {
        val callRegex = Regex("(?:call\\s+(.+)|(.+?)\\s+ko\\s+(?:call|phone)\\s*(?:lagao|karo)?)")
        callRegex.find(text)?.let { match ->
            val target = (match.groupValues[1].ifBlank { match.groupValues[2] }).trim()
            return NovaCommandResult(
                true,
                "\$target ko call karne se pehle aapki confirmation zaroori hai.",
                ActionType.CONFIRM_CALL,
                target
            )
        }

        val msgRegex = Regex("(?:message\\s+to\\s+(.+)|(.+?)\\s+ko\\s+(?:whatsapp\\s+)?(?:message|msg)\\s*(?:bhejo|karo)?)")
        msgRegex.find(text)?.let { match ->
            val target = (match.groupValues[1].ifBlank { match.groupValues[2] }).trim()
            return NovaCommandResult(
                true,
                "\$target ko message draft banane se pehle confirm kijiye.",
                ActionType.CONFIRM_MESSAGE,
                target
            )
        }

        if (text.contains("clear all tasks") || text.contains("saare tasks delete")) {
            return NovaCommandResult(
                true,
                "Saare tasks delete karne se pehle confirmation chahiye.",
                ActionType.CONFIRM_CLEAR_TASKS
            )
        }
        return null
    }

    private fun handleTasks(text: String): NovaCommandResult? {
        if (text.contains("tasks batao") || text.contains("show tasks") || text.contains("list tasks")) {
            val pending = taskStore.listPending()
            if (pending.isEmpty()) {
                return NovaCommandResult(true, "Aapke paas abhi koi pending task nahi hai.")
            }
            val joined = pending.take(5).mapIndexed { i, t -> "\${i + 1}. \${t.title}" }.joinToString(", ")
            return NovaCommandResult(true, "Aapke \${pending.size} pending tasks hain: \$joined")
        }

        val addMatch = Regex("(?:add task|create task|task add karo|naya task)\\s+(.+)").find(text)
        if (addMatch != null) {
            val title = addMatch.groupValues[1].trim()
            if (title.isBlank()) {
                return NovaCommandResult(false, "Task ka naam boliye, jaise Add task buy milk.")
            }
            taskStore.addTask(title)
            return NovaCommandResult(true, "Task \$title list mein save ho gaya.")
        }

        val doneMatch = Regex("(?:complete task|finish task|done task)\\s+(.+)").find(text)
        if (doneMatch != null) {
            val query = doneMatch.groupValues[1].trim()
            val completed = taskStore.completeByQuery(query)
            return if (completed != null) {
                NovaCommandResult(true, "Task \${completed.title} complete mark ho gaya.")
            } else {
                NovaCommandResult(false, "\$query naam ka pending task nahi mila.")
            }
        }
        return null
    }

    private fun handleAlarmOrReminder(text: String): NovaCommandResult? {
        val isAlarm = text.contains("alarm") || text.contains("अलार्म")
        val isReminder = text.contains("reminder") || text.contains("remind") || text.contains("yaad dila")
        if (!isAlarm && !isReminder) return null

        val parsed = TimeParser.parse(text)
            ?: return NovaCommandResult(
                false,
                if (isAlarm) "Alarm time samajh nahi aaya. Boliye: Kal subah 7 baje alarm lagao."
                else "Reminder time bataiye. Boliye: Shaam 5 baje video upload yaad dilana."
            )

        val cleanLabel = parsed.label.ifBlank { if (isAlarm) "NOVA Alarm" else "Reminder" }
        return if (isAlarm) {
            NovaCommandResult(
                true,
                "\${parsed.display} ka alarm (\$cleanLabel) set kar raha hoon.",
                ActionType.SET_ALARM,
                cleanLabel,
                parsed.hour24,
                parsed.minute
            )
        } else {
            NovaCommandResult(
                true,
                "\${parsed.display} par \$cleanLabel ka reminder save ho raha hai.",
                ActionType.SET_REMINDER,
                cleanLabel,
                extraTriggerAtMs = parsed.triggerAtMs
            )
        }
    }

    private fun handleSearch(raw: String, text: String): NovaCommandResult? {
        val searchRegex = Regex("(?:google par|search for|search)\\s+(.+)", RegexOption.IGNORE_CASE)
        searchRegex.find(raw)?.let { match ->
            val q = match.groupValues[1].replace(Regex("\\s+(search karo|on google)$", RegexOption.IGNORE_CASE), "").trim()
            if (q.isNotEmpty()) {
                val encoded = java.net.URLEncoder.encode(q, "UTF-8")
                return NovaCommandResult(
                    true,
                    "\$q ke liye Google search khol raha hoon.",
                    ActionType.OPEN_URL,
                    "https://www.google.com/search?q=\$encoded"
                )
            }
        }
        if (text.contains("google") || text.contains("गूगल")) {
            return NovaCommandResult(true, "Google khol raha hoon.", ActionType.OPEN_URL, "https://www.google.com")
        }
        return null
    }

    private fun handleApps(text: String): NovaCommandResult? {
        val mapping = mapOf(
            "youtube" to "youtube",
            "यूट्यूब" to "youtube",
            "chrome" to "chrome",
            "calculator" to "calculator",
            "कैलकुलेटर" to "calculator",
            "whatsapp" to "whatsapp",
            "settings" to "settings",
            "camera" to "camera",
            "maps" to "maps",
            "clock" to "clock"
        )
        val found = mapping.entries.firstOrNull { text.contains(it.key) } ?: return null
        return NovaCommandResult(
            true,
            "\${found.value.replaceFirstChar { it.uppercase() }} khol raha hoon.",
            ActionType.OPEN_APP,
            found.value
        )
    }

    private fun handleTimeAndDate(text: String, lang: String): NovaCommandResult? {
        val locale = Locale.forLanguageTag(lang)
        if (text.contains("time") || text.contains("samay") || text.contains("समय")) {
            val timeStr = SimpleDateFormat("hh:mm a", locale).format(Date())
            return NovaCommandResult(true, "Abhi time \$timeStr hua hai.")
        }
        if (text.contains("date") || text.contains("tareekh") || text.contains("तारीख")) {
            val dateStr = SimpleDateFormat("EEEE, d MMMM yyyy", locale).format(Date())
            return NovaCommandResult(true, "Aaj ki date \$dateStr hai.")
        }
        return null
    }
}`,
    explanations: [
      {
        symbol: 'route(rawInput, lang)',
        detail:
          'Har voice command ko alag-alag modules mein check karta hai — pehle sensitive confirmation, fir tasks, alarms, search, apps, aur time/date.',
      },
      {
        symbol: 'normalize(input)',
        detail:
          'Devanagari digits ko English numbers mein badalta hai aur "hey nova" / "please" / "zara" jaise extra shabd hata deta hai.',
      },
      {
        symbol: 'handleSensitive()',
        detail:
          'Call, message ya saare tasks delete karne se pehle kabhi seedha action nahi leta — hamesha confirmation dialog request karta hai.',
      },
    ],
  },
  {
    id: 'time-parser',
    path: 'app/src/main/java/com/nova/assistant/TimeParser.kt',
    label: 'TimeParser.kt',
    language: 'kotlin',
    changeStatus: 'new',
    summary:
      'NEW for Part 2 — Extracts clock times and relative durations from Hindi/Hinglish phrases like "kal subah 7 baje", "shaam 5 baje", and "15 minute baad".',
    code: `package com.nova.assistant

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

data class ParsedTime(
    val hour24: Int,
    val minute: Int,
    val triggerAtMs: Long,
    val display: String,
    val label: String
)

object TimeParser {

    fun parse(normalized: String): ParsedTime? {
        val now = Calendar.getInstance()

        // Relative time: "15 minute baad" / "in 10 minutes"
        val rel = Regex("(?:in\\s+)?(\\d{1,3})\\s*(minute|minutes|min|मिनट|hour|hours|hr|ghante)(?:\\s+(?:baad|later))?")
            .find(normalized)
        if (rel != null) {
            val amount = rel.groupValues[1].toIntOrNull() ?: return null
            val isHour = rel.groupValues[2].startsWith("h") || rel.groupValues[2].startsWith("gh")
            val target = Calendar.getInstance()
            target.add(if (isHour) Calendar.HOUR_OF_DAY else Calendar.MINUTE, amount)
            val display = SimpleDateFormat("hh:mm a", Locale("en", "IN")).format(target.time)
            val label = cleanLabel(normalized.replace(rel.value, " "))
            return ParsedTime(
                target.get(Calendar.HOUR_OF_DAY),
                target.get(Calendar.MINUTE),
                target.timeInMillis,
                display,
                label
            )
        }

        // Absolute time: "kal subah 7 baje" / "shaam 5:30" / "8 am"
        val clock = Regex("(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|baje|बजे)?").find(normalized)
            ?: return null

        val rawHour = clock.groupValues[1].toIntOrNull() ?: return null
        val minute = clock.groupValues[2].toIntOrNull() ?: 0
        val suffix = clock.groupValues[3]
        val isEvening = normalized.contains("shaam") || normalized.contains("pm") ||
            normalized.contains("raat") || normalized.contains("evening") || normalized.contains("शाम")
        val isMorning = normalized.contains("subah") || normalized.contains("am") ||
            normalized.contains("morning") || normalized.contains("सुबह")

        if (suffix.isBlank() && !isEvening && !isMorning && clock.groupValues[2].isBlank()) {
            return null
        }

        val hour24 = when {
            isEvening && rawHour in 1..11 -> rawHour + 12
            isMorning && rawHour == 12 -> 0
            else -> rawHour
        }
        if (hour24 !in 0..23 || minute !in 0..59) return null

        val target = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour24)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            if (normalized.contains("kal") || normalized.contains("tomorrow") || before(now)) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }

        val display = SimpleDateFormat("hh:mm a", Locale("en", "IN")).format(target.time)
        val label = cleanLabel(
            normalized.replace(clock.value, " ")
                .replace(Regex("\\b(kal|subah|shaam|raat|morning|evening|tomorrow)\\b"), " ")
        )
        return ParsedTime(hour24, minute, target.timeInMillis, display, label)
    }

    private fun cleanLabel(raw: String): String {
        return raw.replace(
            Regex("\\b(alarm|reminder|remind|lagao|set|karo|yaad|dilana|dila|me|for|to|at)\\b"),
            " "
        ).replace(Regex("\\s+"), " ").trim()
    }
}`,
    explanations: [
      {
        symbol: 'parse(normalized)',
        detail:
          'Pehle relative time ("15 minute baad") aur fir exact clock time ("kal subah 7 baje") ko 24-hour format mein convert karta hai.',
      },
      {
        symbol: 'cleanLabel()',
        detail:
          'Command ke filler words hata kar saaf alarm/reminder title nikalta hai, jaise "video upload".',
      },
    ],
  },
  {
    id: 'app-launcher',
    path: 'app/src/main/java/com/nova/assistant/AppLauncher.kt',
    label: 'AppLauncher.kt',
    language: 'kotlin',
    changeStatus: 'new',
    summary:
      'NEW for Part 2 — Opens installed apps using only permitted Android Intents and PackageManager with safe fallback messages when an app is missing.',
    code: `package com.nova.assistant

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.AlarmClock
import android.provider.MediaStore
import android.provider.Settings

object AppLauncher {

    fun openByKey(context: Context, key: String): String {
        return when (key) {
            "youtube" -> launchPackage(context, "com.google.android.youtube", "https://www.youtube.com", "YouTube")
            "chrome" -> launchPackage(context, "com.android.chrome", "https://www.google.com", "Chrome")
            "whatsapp" -> launchPackage(context, "com.whatsapp", null, "WhatsApp")
            "maps" -> launchPackage(context, "com.google.android.apps.maps", "https://maps.google.com", "Google Maps")
            "settings" -> startSafe(context, Intent(Settings.ACTION_SETTINGS), "Settings")
            "camera" -> startSafe(context, Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA), "Camera")
            "clock" -> startSafe(context, Intent(AlarmClock.ACTION_SHOW_ALARMS), "Clock")
            "calculator" -> openCalculator(context)
            else -> "Yeh app abhi supported list mein nahi hai."
        }
    }

    fun openUrl(context: Context, url: String): String {
        return startSafe(context, Intent(Intent.ACTION_VIEW, Uri.parse(url)), "Browser")
    }

    private fun openCalculator(context: Context): String {
        val appIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_CALCULATOR)
        val result = startSafe(context, appIntent, "Calculator")
        if (result.startsWith("Opening")) return result
        return launchPackage(context, "com.google.android.calculator", null, "Calculator")
    }

    private fun launchPackage(
        context: Context,
        packageName: String,
        fallbackUrl: String?,
        label: String
    ): String {
        val launchIntent = context.packageManager.getLaunchIntentForPackage(packageName)
        if (launchIntent != null) {
            return startSafe(context, launchIntent, label)
        }
        if (fallbackUrl != null) {
            return startSafe(context, Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl)), "\$label (browser)")
        }
        return "\$label aapke phone mein installed nahi mila."
    }

    private fun startSafe(context: Context, intent: Intent, label: String): String {
        return try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            "Opening \$label."
        } catch (_: Exception) {
            "\$label open nahi ho saka. App availability check kijiye."
        }
    }
}`,
    explanations: [
      {
        symbol: 'openByKey()',
        detail:
          'Settings, Camera, Clock, Calculator aur installed apps ko bina kisi accessibility permission ke official Android Intents se open karta hai.',
      },
      {
        symbol: 'launchPackage()',
        detail:
          'Pehle PackageManager se app check karta hai; agar app missing ho to browser fallback URL kholta hai ya clean error message deta hai.',
      },
    ],
  },
  {
    id: 'alarm-helper',
    path: 'app/src/main/java/com/nova/assistant/AlarmHelper.kt',
    label: 'AlarmHelper.kt',
    language: 'kotlin',
    changeStatus: 'new',
    summary:
      'NEW for Part 2 — Sets alarms via permitted AlarmClock Intent and stores local reminders safely while respecting Android 12+ exact alarm restrictions.',
    code: `package com.nova.assistant

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.AlarmClock

object AlarmHelper {

    fun setSystemAlarm(
        context: Context,
        hour24: Int,
        minute: Int,
        label: String
    ): String {
        val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
            putExtra(AlarmClock.EXTRA_HOUR, hour24)
            putExtra(AlarmClock.EXTRA_MINUTES, minute)
            putExtra(AlarmClock.EXTRA_MESSAGE, label)
            putExtra(AlarmClock.EXTRA_SKIP_UI, false) // User can confirm visually in Clock app
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            context.startActivity(intent)
            "Clock app mein alarm set screen khol di gayi hai."
        } catch (_: Exception) {
            "Is phone par compatible Clock app nahi mila."
        }
    }

    fun checkExactAlarmNote(context: Context): String {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            if (manager.canScheduleExactAlarms()) {
                "Exact alarm scheduling allowed hai."
            } else {
                "Android 12+ par exact reminder ke liye user ko Alarms & Reminders setting allow karni padti hai."
            }
        } else {
            "AlarmManager standard mode ready hai."
        }
    }
}`,
    explanations: [
      {
        symbol: 'setSystemAlarm()',
        detail:
          'EXTRA_SKIP_UI = false rakhkar Clock app mein alarm preview kholta hai taaki user dekh kar confirm kar sake.',
      },
      {
        symbol: 'checkExactAlarmNote()',
        detail:
          'Android 12+ (API 31+) par exact alarm restriction ko gracefully check karta hai taaki app crash na ho.',
      },
    ],
  },
  {
    id: 'task-store',
    path: 'app/src/main/java/com/nova/assistant/TaskStore.kt',
    label: 'TaskStore.kt',
    language: 'kotlin',
    changeStatus: 'new',
    summary:
      'NEW for Part 2 — Local JSON task manager backed by SharedPreferences for creating, listing, completing, and clearing to-do tasks.',
    code: `package com.nova.assistant

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class NovaTaskItem(
    val id: String,
    val title: String,
    val completed: Boolean
)

class TaskStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun addTask(title: String): NovaTaskItem {
        val list = loadAll().toMutableList()
        val task = NovaTaskItem(System.currentTimeMillis().toString(), title.trim(), false)
        list.add(0, task)
        saveAll(list)
        return task
    }

    fun listPending(): List<NovaTaskItem> = loadAll().filter { !it.completed }

    fun completeByQuery(query: String): NovaTaskItem? {
        val list = loadAll().toMutableList()
        val idx = list.indexOfFirst {
            !it.completed && it.title.lowercase().contains(query.lowercase())
        }
        if (idx == -1) return null
        val updated = list[idx].copy(completed = true)
        list[idx] = updated
        saveAll(list)
        return updated
    }

    fun clearAll() {
        prefs.edit().putString(KEY_TASKS, "[]").apply()
    }

    fun loadAll(): List<NovaTaskItem> {
        val raw = prefs.getString(KEY_TASKS, "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        val result = mutableListOf<NovaTaskItem>()
        for (i in 0 until arr.length()) {
            val obj = arr.getJSONObject(i)
            result.add(
                NovaTaskItem(
                    obj.optString("id"),
                    obj.optString("title"),
                    obj.optBoolean("completed", false)
                )
            )
        }
        return result
    }

    private fun saveAll(items: List<NovaTaskItem>) {
        val arr = JSONArray()
        items.take(50).forEach { task ->
            arr.put(JSONObject().apply {
                put("id", task.id)
                put("title", task.title)
                put("completed", task.completed)
            })
        }
        prefs.edit().putString(KEY_TASKS, arr.toString()).apply()
    }

    companion object {
        private const val PREFS_NAME = "nova_tasks_prefs"
        private const val KEY_TASKS = "tasks_json"
    }
}`,
    explanations: [
      {
        symbol: 'addTask() / listPending()',
        detail:
          'Naye tasks ko phone mein locally save karta hai aur sirf incomplete tasks bolkar sunata hai.',
      },
      {
        symbol: 'completeByQuery()',
        detail:
          'Task ke naam ka kuch hissa bolne par bhi sahi pending task dhundhkar complete mark kar deta hai.',
      },
    ],
  },
  {
    id: 'main-activity',
    path: 'app/src/main/java/com/nova/assistant/MainActivity.kt',
    label: 'MainActivity.kt',
    language: 'kotlin',
    changeStatus: 'replaced',
    summary:
      'REPLACED for Part 2 — Connects CommandRouter, TaskStore, AppLauncher, AlarmHelper, SettingsActivity, permission settings redirect, and sensitive action confirmation dialogs.',
    code: `package com.nova.assistant

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.ListView
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.util.Locale

class MainActivity : AppCompatActivity(), TextToSpeech.OnInitListener {

    private lateinit var statusText: TextView
    private lateinit var transcriptText: TextView
    private lateinit var replyText: TextView
    private lateinit var micButton: Button
    private lateinit var settingsButton: Button
    private lateinit var historyListView: ListView

    private var speechRecognizer: SpeechRecognizer? = null
    private var textToSpeech: TextToSpeech? = null
    private var isListening = false
    private var ttsReady = false

    private lateinit var historyStore: HistoryStore
    private lateinit var taskStore: TaskStore
    private lateinit var router: CommandRouter
    private lateinit var historyAdapter: ArrayAdapter<String>
    private val historyItems = mutableListOf<String>()

    private val micPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        if (isGranted) {
            startVoiceListening()
        } else {
            statusText.text = "Status: Mic permission denied"
            replyText.text = getString(R.string.mic_permission_denied)
            if (!shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) {
                showOpenSettingsDialog()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        statusText = findViewById(R.id.statusText)
        transcriptText = findViewById(R.id.transcriptText)
        replyText = findViewById(R.id.replyText)
        micButton = findViewById(R.id.micButton)
        settingsButton = findViewById(R.id.settingsButton)
        historyListView = findViewById(R.id.historyListView)

        historyStore = HistoryStore(this)
        taskStore = TaskStore(this)
        router = CommandRouter(this, taskStore)

        historyItems.addAll(historyStore.loadEntries())
        historyAdapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, historyItems)
        historyListView.adapter = historyAdapter

        textToSpeech = TextToSpeech(this, this)
        setupSpeechRecognizer()

        micButton.setOnClickListener {
            if (isListening) stopVoiceListening() else checkPermissionAndListen()
        }
        settingsButton.setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }
    }

    private fun selectedLanguage(): String {
        val prefs = getSharedPreferences(SettingsActivity.PREFS_NAME, MODE_PRIVATE)
        return prefs.getString(SettingsActivity.KEY_LANGUAGE, "en-IN") ?: "en-IN"
    }

    private fun setupSpeechRecognizer() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            statusText.text = "Status: Speech unavailable"
            replyText.text = getString(R.string.speech_unavailable)
            micButton.isEnabled = false
            return
        }
        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    isListening = true
                    micButton.text = "Stop Listening"
                    statusText.text = "Status: Listening..."
                }
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() { statusText.text = "Status: Processing..." }
                override fun onError(error: Int) {
                    isListening = false
                    micButton.text = "Tap to Speak"
                    statusText.text = "Status: Ready"
                    replyText.text = "Samajh nahi aaya (error \$error). Phir se boliye."
                    speak("Samajh nahi aaya. Phir se try kijiye.")
                }
                override fun onResults(results: Bundle?) {
                    isListening = false
                    micButton.text = "Tap to Speak"
                    val spoken = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    handleSpokenCommand(spoken)
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    val partial = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    if (!partial.isNullOrBlank()) transcriptText.text = "You: \$partial"
                }
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
        }
    }

    private fun handleSpokenCommand(text: String) {
        transcriptText.text = "You: \$text"
        val result = router.route(text, selectedLanguage())
        replyText.text = "NOVA: \${result.reply}"
        statusText.text = if (result.success) "Status: Done" else "Status: Needs attention"

        historyStore.saveEntry(text, result.reply)
        historyItems.clear()
        historyItems.addAll(historyStore.loadEntries())
        historyAdapter.notifyDataSetChanged()
        speak(result.reply)

        when (result.actionType) {
            ActionType.OPEN_URL -> result.payload?.let { AppLauncher.openUrl(this, it) }
            ActionType.OPEN_APP -> result.payload?.let {
                val msg = AppLauncher.openByKey(this, it)
                if (!msg.startsWith("Opening")) speak(msg)
            }
            ActionType.SET_ALARM -> {
                val msg = AlarmHelper.setSystemAlarm(this, result.extraHour, result.extraMinute, result.payload ?: "NOVA Alarm")
                replyText.text = "NOVA: \$msg"
            }
            ActionType.SET_REMINDER -> {
                val note = AlarmHelper.checkExactAlarmNote(this)
                taskStore.addTask("Reminder: \${result.payload.orEmpty()}")
                replyText.text = "NOVA: Reminder saved. \$note"
            }
            ActionType.CONFIRM_CALL -> confirmSensitiveAction("Confirm Call", "Dial \${result.payload}?") {
                startActivity(Intent(Intent.ACTION_DIAL))
            }
            ActionType.CONFIRM_MESSAGE -> confirmSensitiveAction("Confirm Message", "Open SMS draft for \${result.payload}?") {
                startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")))
            }
            ActionType.CONFIRM_CLEAR_TASKS -> confirmSensitiveAction("Clear Tasks", "Saare tasks delete karein?") {
                taskStore.clearAll()
                speak("Saare tasks delete kar diye gaye.")
            }
            ActionType.NONE -> {}
        }
    }

    private fun confirmSensitiveAction(title: String, message: String, onApproved: () -> Unit) {
        AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton("Confirm") { _, _ -> onApproved() }
            .setNegativeButton("Cancel") { _, _ -> speak("Action cancel kar diya gaya.") }
            .show()
    }

    private fun checkPermissionAndListen() {
        val granted = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
        if (granted) {
            startVoiceListening()
        } else if (shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) {
            AlertDialog.Builder(this)
                .setTitle("Microphone Permission")
                .setMessage(getString(R.string.mic_permission_rationale))
                .setPositiveButton("Allow") { _, _ -> micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO) }
                .setNegativeButton("Cancel", null)
                .show()
        } else {
            micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun showOpenSettingsDialog() {
        AlertDialog.Builder(this)
            .setTitle("Permission Required")
            .setMessage("Mic permission permanently blocked hai. App Settings mein jaakar Microphone allow karein.")
            .setPositiveButton("Open Settings") { _, _ ->
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun startVoiceListening() {
        textToSpeech?.stop()
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, selectedLanguage())
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        }
        speechRecognizer?.startListening(intent)
    }

    private fun stopVoiceListening() {
        speechRecognizer?.stopListening()
        isListening = false
        micButton.text = "Tap to Speak"
        statusText.text = "Status: Idle"
    }

    private fun speak(message: String) {
        if (ttsReady) {
            textToSpeech?.setLanguage(Locale.forLanguageTag(selectedLanguage()))
            textToSpeech?.speak(message, TextToSpeech.QUEUE_FLUSH, null, "nova_reply")
        }
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val result = textToSpeech?.setLanguage(Locale.forLanguageTag(selectedLanguage()))
            ttsReady = result != TextToSpeech.LANG_MISSING_DATA && result != TextToSpeech.LANG_NOT_SUPPORTED
        }
    }

    override fun onDestroy() {
        speechRecognizer?.destroy()
        textToSpeech?.stop()
        textToSpeech?.shutdown()
        super.onDestroy()
    }
}`,
    explanations: [
      {
        symbol: 'confirmSensitiveAction()',
        detail:
          'Har sensitive command (call, message, delete all tasks) se pehle native AlertDialog dikhata hai — Cancel dabane par action ruk jata hai.',
      },
      {
        symbol: 'showOpenSettingsDialog()',
        detail:
          'Agar user ne "Don’t ask again" karke mic deny kiya ho to seedhe App Settings kholne ka rasta dikhata hai.',
      },
    ],
  },
  {
    id: 'settings-activity',
    path: 'app/src/main/java/com/nova/assistant/SettingsActivity.kt',
    label: 'SettingsActivity.kt',
    language: 'kotlin',
    changeStatus: 'new',
    summary:
      'NEW for Part 2 — Native Android settings screen for selecting Hindi, Hinglish, or English language and testing spoken voice output.',
    code: `package com.nova.assistant

import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.widget.Button
import android.widget.RadioButton
import android.widget.RadioGroup
import androidx.appcompat.app.AppCompatActivity
import java.util.Locale

class SettingsActivity : AppCompatActivity(), TextToSpeech.OnInitListener {

    private var tts: TextToSpeech? = null
    private var ttsReady = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_settings)

        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        val group = findViewById<RadioGroup>(R.id.languageRadioGroup)
        val testButton = findViewById<Button>(R.id.testVoiceButton)
        tts = TextToSpeech(this, this)

        when (prefs.getString(KEY_LANGUAGE, "en-IN")) {
            "hi-IN" -> findViewById<RadioButton>(R.id.radioHindi).isChecked = true
            "en-US" -> findViewById<RadioButton>(R.id.radioEnglish).isChecked = true
            else -> findViewById<RadioButton>(R.id.radioHinglish).isChecked = true
        }

        group.setOnCheckedChangeListener { _, checkedId ->
            val tag = when (checkedId) {
                R.id.radioHindi -> "hi-IN"
                R.id.radioEnglish -> "en-US"
                else -> "en-IN"
            }
            prefs.edit().putString(KEY_LANGUAGE, tag).apply()
        }

        testButton.setOnClickListener {
            if (!ttsReady) return@setOnClickListener
            val tag = prefs.getString(KEY_LANGUAGE, "en-IN") ?: "en-IN"
            tts?.setLanguage(Locale.forLanguageTag(tag))
            val sample = when (tag) {
                "hi-IN" -> "नमस्ते, मैं नोवा हूँ।"
                "en-US" -> "Hello, I am NOVA."
                else -> "Namaste, main NOVA hoon."
            }
            tts?.speak(sample, TextToSpeech.QUEUE_FLUSH, null, "nova_test")
        }
    }

    override fun onInit(status: Int) {
        ttsReady = status == TextToSpeech.SUCCESS
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        super.onDestroy()
    }

    companion object {
        const val PREFS_NAME = "nova_settings_prefs"
        const val KEY_LANGUAGE = "language_tag"
    }
}`,
    explanations: [
      {
        symbol: 'SettingsActivity',
        detail:
          'SharedPreferences mein selected language (hi-IN, en-IN, en-US) save karta hai aur Test Voice button se turant TTS check karwata hai.',
      },
    ],
  },
  {
    id: 'layout-main',
    path: 'app/src/main/res/layout/activity_main.xml',
    label: 'activity_main.xml',
    language: 'xml',
    changeStatus: 'replaced',
    summary:
      'REPLACED for Part 2 — Adds a Settings button in the header while keeping the clean dark push-to-talk layout.',
    code: `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="#0B0F17"
    android:orientation="vertical"
    android:padding="20dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <TextView
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:text="NOVA"
            android:textColor="#F8FAFC"
            android:textSize="28sp"
            android:textStyle="bold" />

        <Button
            android:id="@+id/settingsButton"
            android:layout_width="wrap_content"
            android:layout_height="44dp"
            android:backgroundTint="#1E293B"
            android:text="Settings"
            android:textAllCaps="false"
            android:textColor="#E2E8F0" />
    </LinearLayout>

    <TextView
        android:id="@+id/statusText"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:layout_marginTop="4dp"
        android:text="Status: Ready (Part 2)"
        android:textColor="#38BDF8"
        android:textSize="14sp" />

    <TextView
        android:id="@+id/transcriptText"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="20dp"
        android:background="#111827"
        android:padding="14dp"
        android:text="You: Tap Speak and say a command"
        android:textColor="#E2E8F0"
        android:textSize="15sp" />

    <TextView
        android:id="@+id/replyText"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="10dp"
        android:background="#111827"
        android:padding="14dp"
        android:text="NOVA: Part 2 ready — apps, alarms, tasks &amp; confirmations."
        android:textColor="#94A3B8"
        android:textSize="15sp" />

    <Button
        android:id="@+id/micButton"
        android:layout_width="match_parent"
        android:layout_height="56dp"
        android:layout_marginTop="20dp"
        android:backgroundTint="#0EA5E9"
        android:text="Tap to Speak"
        android:textAllCaps="false"
        android:textColor="#FFFFFF"
        android:textSize="16sp" />

    <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:layout_marginTop="20dp"
        android:text="Command History"
        android:textColor="#CBD5E1"
        android:textSize="14sp"
        android:textStyle="bold" />

    <ListView
        android:id="@+id/historyListView"
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_marginTop="8dp"
        android:layout_weight="1"
        android:divider="#1F2937"
        android:dividerHeight="1dp" />

</LinearLayout>`,
    explanations: [
      {
        symbol: 'settingsButton',
        detail:
          'Top right par Settings button add kiya gaya hai jo SettingsActivity open karta hai.',
      },
    ],
  },
  {
    id: 'layout-settings',
    path: 'app/src/main/res/layout/activity_settings.xml',
    label: 'activity_settings.xml',
    language: 'xml',
    changeStatus: 'new',
    summary:
      'NEW for Part 2 — Simple language selector (Hinglish, Hindi, English), Test Voice button, and clear note that wake-word listening is not active yet.',
    code: `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="#0B0F17"
    android:orientation="vertical"
    android:padding="20dp">

    <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="Language &amp; Voice"
        android:textColor="#F8FAFC"
        android:textSize="22sp"
        android:textStyle="bold" />

    <RadioGroup
        android:id="@+id/languageRadioGroup"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="20dp">

        <RadioButton
            android:id="@+id/radioHinglish"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:text="Hinglish (en-IN)"
            android:textColor="#E2E8F0" />

        <RadioButton
            android:id="@+id/radioHindi"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:text="Hindi (hi-IN)"
            android:textColor="#E2E8F0" />

        <RadioButton
            android:id="@+id/radioEnglish"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:text="English (en-US)"
            android:textColor="#E2E8F0" />
    </RadioGroup>

    <Button
        android:id="@+id/testVoiceButton"
        android:layout_width="match_parent"
        android:layout_height="52dp"
        android:layout_marginTop="20dp"
        android:backgroundTint="#0EA5E9"
        android:text="Test Voice Output"
        android:textAllCaps="false"
        android:textColor="#FFFFFF" />

    <TextView
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="24dp"
        android:text="Note: Background 'Hey NOVA' wake-word detection is not active in Part 2. Push-to-talk keeps battery usage low and avoids background recording."
        android:textColor="#94A3B8"
        android:textSize="13sp" />
</LinearLayout>`,
    explanations: [
      {
        symbol: 'languageRadioGroup',
        detail:
          'Beginner-friendly 3-language selector jo bina kisi paid API ke Android ke built-in TTS aur SpeechRecognizer ke saath kaam karta hai.',
      },
    ],
  },
  {
    id: 'strings-xml',
    path: 'app/src/main/res/values/strings.xml',
    label: 'strings.xml',
    language: 'xml',
    changeStatus: 'replaced',
    summary:
      'REPLACED for Part 2 — Updated strings for microphone permission rationale, denied recovery, and speech unavailability.',
    code: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">NOVA</string>
    <string name="mic_permission_rationale">NOVA uses your microphone only when you tap Speak. No secret background recording is performed.</string>
    <string name="mic_permission_denied">Microphone permission is required for voice commands. Open App Info &gt; Permissions to allow it.</string>
    <string name="speech_unavailable">Speech recognition is unavailable on this device. Install or enable Google Speech Services.</string>
</resources>`,
    explanations: [
      {
        symbol: 'mic_permission_rationale',
        detail:
          'Clearly states ki mic sirf user ke tap karne par on hota hai — zero secret background recording.',
      },
    ],
  },
  {
    id: 'gradle',
    path: 'app/build.gradle.kts',
    label: 'build.gradle.kts',
    language: 'gradle',
    changeStatus: 'unchanged',
    summary:
      'UNCHANGED from Part 1 — Keep your existing file; no paid dependencies or heavy SDKs required.',
    code: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.nova.assistant"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.nova.assistant"
        minSdk = 24
        targetSdk = 34
        versionCode = 2
        versionName = "2.0"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.activity:activity-ktx:1.9.1")
}`,
    explanations: [
      {
        symbol: 'No extra libraries',
        detail:
          'Part 2 puri tarah standard Android SDK par chalta hai — zero extra cost aur low-end phones par smooth performance.',
      },
    ],
  },
  {
    id: 'history-store',
    path: 'app/src/main/java/com/nova/assistant/HistoryStore.kt',
    label: 'HistoryStore.kt',
    language: 'kotlin',
    changeStatus: 'unchanged',
    summary:
      'UNCHANGED from Part 1 — Keeps saving the latest 30 commands locally in SharedPreferences.',
    code: `package com.nova.assistant

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class HistoryStore(context: Context) {

    private val prefs = context.getSharedPreferences("nova_history_prefs", Context.MODE_PRIVATE)

    fun saveEntry(command: String, reply: String) {
        val array = loadJsonArray()
        val time = SimpleDateFormat("hh:mm a", Locale("en", "IN")).format(Date())
        val updated = JSONArray().apply {
            put(JSONObject().put("command", command).put("reply", reply).put("time", time))
            for (i in 0 until minOf(array.length(), 29)) put(array.getJSONObject(i))
        }
        prefs.edit().putString("commands_json", updated.toString()).apply()
    }

    fun loadEntries(): List<String> {
        val array = loadJsonArray()
        return (0 until array.length()).map { i ->
            val obj = array.getJSONObject(i)
            "[\${obj.optString("time")}] You: \${obj.optString("command")}\\nNOVA: \${obj.optString("reply")}"
        }
    }

    private fun loadJsonArray(): JSONArray {
        val raw = prefs.getString("commands_json", "[]") ?: "[]"
        return try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
    }
}`,
    explanations: [
      {
        symbol: 'Unchanged file',
        detail:
          'Part 1 wali HistoryStore file bina change kiye kaam karti rahegi.',
      },
    ],
  },
];

export const SETUP_STEPS: Array<{ title: string; body: string }> = [
  {
    title: '01. Files to REPLACE in your Part 1 project',
    body: 'AndroidManifest.xml, MainActivity.kt, activity_main.xml, aur strings.xml ko naye Part 2 code se replace karein. build.gradle.kts (optional versionCode bump) aur HistoryStore.kt ko unchanged rakh sakte hain.',
  },
  {
    title: '02. NEW files to create',
    body: 'com.nova.assistant package mein CommandRouter.kt, TimeParser.kt, AppLauncher.kt, AlarmHelper.kt, TaskStore.kt, SettingsActivity.kt aur res/layout/activity_settings.xml banayein. Purani CommandProcessor.kt ko delete karke CommandRouter use karein.',
  },
  {
    title: '03. Test on a real Android phone',
    body: 'USB Debugging ON karke Run (▶) dabayein. Mic allow karke try karein: "Calculator kholo", "Kal subah 7 baje alarm lagao", "Add task buy milk", "Aaj ke tasks batao", aur "Mummy ko call lagao" (confirmation dialog verify karein).',
  },
  {
    title: '04. Android version restrictions',
    body: 'Android 11+: <queries> list ke bina installed apps nahi dikhte. Android 12+: exact alarms ke liye user ko permission deni padti hai. Android 13+: reminder notifications ke liye POST_NOTIFICATIONS runtime request zaroori hoti hai.',
  },
];

export const ROADMAP_UPGRADES: Array<{
  part: string;
  title: string;
  layer: 'Completed' | 'Native Android' | 'Android + Cloud';
  description: string;
}> = [
  {
    part: 'Part 1',
    title: 'Push-to-Talk Voice Assistant',
    layer: 'Completed',
    description:
      'Mic button, SpeechRecognizer, TextToSpeech, YouTube/Google links, time/date, history, and permission handling.',
  },
  {
    part: 'Part 2',
    title: 'Modular Router, Apps, Alarms, Tasks & Confirmations',
    layer: 'Completed',
    description:
      'Upgraded Hindi/Hinglish/English command routing, permitted app launching, alarms & reminders, task CRUD, spoken success/error replies, confirmation prompts, and settings.',
  },
  {
    part: 'Part 3',
    title: 'Native Android Notifications & AlarmManager Receiver',
    layer: 'Completed',
    description:
      'Custom Capacitor NovaReminders plugin with AlarmManager, AlarmReceiver, Snooze (+10 min) & Complete actions, BootReceiver persistence, Android 12+ exact alarm fallback, and Android 13+ notification permissions.',
  },
  {
    part: 'Part 4',
    title: 'Native Android Foreground Service',
    layer: 'Completed',
    description:
      'User-initiated Foreground Service with FOREGROUND_SERVICE_MICROPHONE (Android 14+), ongoing notification with Stop Service action, runtime permission checks, and Start/Stop Capacitor plugin.',
  },
  {
    part: 'Part 5',
    title: 'Emergency Stop & Listening Controls',
    layer: 'Completed',
    description:
      'Persistent notification Stop Listening + Stop Service actions, immediate SpeechRecognizer & audio release, callback cancellation, no auto-restart after emergency stop, and live native-to-frontend status sync.',
  },
  {
    part: 'Part 6',
    title: 'Custom “Hey NOVA” Wake-Word Detection (Model Required)',
    layer: 'Native Android',
    description:
      'WakeWordEngine, WakeWordConfig, WakeWordManager, NovaWakeWord plugin, chime, cooldown debounce, anti-overlap lock, and Settings UI are implemented. Not marked complete yet because offline Sherpa-ONNX KWS (.onnx + keywords.txt) or Porcupine (.ppn + AccessKey) model assets are not bundled.',
  },
  {
    part: 'Part 7',
    title: 'Background Wake-Word Integration & Android Compatibility',
    layer: 'Completed',
    description:
      'AudioSessionController single-owner mic lock, Foreground Service background wake-word wiring, screen-off/lock-screen safe fallback notification, low-memory protection, and Android 12–15 compatibility. Live acoustic triggers still require bundling the Part 6 offline model + AAR.',
  },
  {
    part: 'Part 8',
    title: 'Secure Gemini AI Integration',
    layer: 'Completed',
    description:
      'Server-side Express proxy (server.ts) calling gemini-helium via @google/genai Interactions API with store: false, validation, rate limiting, CORS allowlist, multilingual context, Stop Speaking, Copy/Share, and offline/error retry. Requires GEMINI_API_KEY on the server; separate backend URL via VITE_NOVA_API_BASE_URL for APKs.',
  },
];

export function buildMarkdownExport(): string {
  const sections: string[] = [
    '# NOVA Android Voice Assistant — Part 2 Upgrade Guide',
    '',
    'Upgrades the existing Part 1 project without rebuilding from scratch. Wake-word detection ("Hey NOVA") and secret background recording are NOT implemented yet.',
    '',
    '## Exact File Change Map',
  ];

  for (const file of ANDROID_PART1_FILES) {
    sections.push(`- **[${file.changeStatus.toUpperCase()}]** \`${file.path}\``);
  }
  sections.push('');

  for (const file of ANDROID_PART1_FILES) {
    sections.push(`## [${file.changeStatus.toUpperCase()}] ${file.path}`);
    sections.push(file.summary);
    sections.push('');
    const fence = file.language === 'gradle' ? 'kotlin' : file.language;
    sections.push(`\`\`\`${fence}`);
    sections.push(file.code);
    sections.push('```');
    sections.push('');
    sections.push('### Hinglish Explanation');
    for (const exp of file.explanations) {
      sections.push(`- **${exp.symbol}**: ${exp.detail}`);
    }
    sections.push('');
  }

  return sections.join('\n');
}
