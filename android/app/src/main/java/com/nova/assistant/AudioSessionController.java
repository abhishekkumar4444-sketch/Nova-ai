package com.nova.assistant;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.Build;
import android.os.PowerManager;

/**
 * Part 7: Single-owner audio session arbiter & Android privacy/compatibility checks.
 *
 * Guarantees:
 * - Only ONE component owns the microphone at a time (wake_word OR command, never both).
 * - Never bypasses Android lock-screen privacy restrictions.
 * - Tracks app foreground visibility, screen interactivity, and lock state safely.
 * - Provides explicit foreground fallback flag when background command capture is restricted.
 */
public final class AudioSessionController {

    public static final String OWNER_NONE = "none";
    public static final String OWNER_WAKE_WORD = "wake_word";
    public static final String OWNER_COMMAND = "command";

    private static final Object LOCK = new Object();

    private static volatile String activeOwner = OWNER_NONE;
    private static volatile boolean appInForeground = false;
    private static volatile boolean foregroundFallbackActive = false;

    private AudioSessionController() {}

    public static String getActiveOwner() {
        return activeOwner;
    }

    public static boolean isAppInForeground() {
        return appInForeground;
    }

    public static void setAppInForeground(boolean inForeground) {
        appInForeground = inForeground;
        if (inForeground) {
            foregroundFallbackActive = false;
        }
    }

    public static boolean isForegroundFallbackActive() {
        return foregroundFallbackActive;
    }

    public static void setForegroundFallbackActive(boolean active) {
        foregroundFallbackActive = active;
    }

    public static boolean acquireForWakeWord(Context context) {
        if (context == null || !NovaAssistantService.hasMicrophonePermission(context)) {
            return false;
        }
        if (NovaAssistantService.isEmergencyStopped()) {
            return false;
        }
        synchronized (LOCK) {
            if (OWNER_COMMAND.equals(activeOwner)) {
                // Command recognition has priority; never overlap microphone sessions.
                return false;
            }
            activeOwner = OWNER_WAKE_WORD;
            return true;
        }
    }

    public static boolean acquireForCommand(Context context) {
        if (context == null || !NovaAssistantService.hasMicrophonePermission(context)) {
            return false;
        }
        synchronized (LOCK) {
            activeOwner = OWNER_COMMAND;
            foregroundFallbackActive = false;
            return true;
        }
    }

    public static void release(String owner) {
        synchronized (LOCK) {
            if (owner != null && owner.equals(activeOwner)) {
                activeOwner = OWNER_NONE;
            }
        }
    }

    public static void forceReleaseAll() {
        synchronized (LOCK) {
            activeOwner = OWNER_NONE;
            foregroundFallbackActive = false;
        }
    }

    public static boolean isDeviceLocked(Context context) {
        if (context == null) return false;
        try {
            KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
            if (km == null) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                return km.isDeviceLocked() || km.isKeyguardLocked();
            }
            return km.isKeyguardLocked();
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isScreenInteractive(Context context) {
        if (context == null) return true;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm == null) return true;
            return pm.isInteractive();
        } catch (Exception ignored) {
            return true;
        }
    }

    /**
     * Strict privacy rule: direct command recognition starts only when the app is visible,
     * the screen is interactive, the device is unlocked, and RECORD_AUDIO is granted.
     * Otherwise NOVA posts a safe "Tap to speak" foreground fallback notification.
     */
    public static boolean isDirectCommandRecognitionPermitted(Context context) {
        if (context == null) return false;
        if (!NovaAssistantService.hasMicrophonePermission(context)) return false;
        if (isDeviceLocked(context)) return false;
        if (!isScreenInteractive(context)) return false;
        return appInForeground;
    }
}
