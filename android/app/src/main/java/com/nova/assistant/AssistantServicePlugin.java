package com.nova.assistant;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Custom Capacitor plugin exposing Part 4 Foreground Service lifecycle controls:
 * - startService
 * - stopService
 * - getServiceStatus
 * - openAppSettings
 *
 * Strictly enforces runtime microphone permission before starting the service
 * and handles Android 12-15 foreground service restrictions gracefully.
 */
@CapacitorPlugin(
    name = "NovaAssistantService",
    permissions = {
        @Permission(
            alias = "microphone",
            strings = { Manifest.permission.RECORD_AUDIO }
        ),
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class AssistantServicePlugin extends Plugin {

    @Override
    public void load() {
        NovaAssistantService.ensureChannel(getContext());
    }

    @PluginMethod
    public void getServiceStatus(PluginCall call) {
        call.resolve(buildStatusObject(null));
    }

    @PluginMethod
    public void startService(PluginCall call) {
        NovaAssistantService.clearLastError();

        // Step 1: Microphone permission is mandatory before microphone foreground service.
        if (getPermissionState("microphone") != PermissionState.GRANTED ||
            !NovaAssistantService.hasMicrophonePermission(getContext())) {
            requestPermissionForAlias("microphone", call, "microphonePermissionCallback");
            return;
        }

        // Step 2: On Android 13+, request notification permission if still in prompt state
        // so the ongoing service notification is clearly visible to the user.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "notificationsThenStartCallback");
            return;
        }

        launchForegroundService(call);
    }

    @PermissionCallback
    private void microphonePermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED ||
            !NovaAssistantService.hasMicrophonePermission(getContext())) {
            JSObject result = buildStatusObject(
                "Microphone permission denied. Grant Microphone access in Settings to start the assistant service."
            );
            result.put("started", false);
            call.resolve(result);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "notificationsThenStartCallback");
            return;
        }

        launchForegroundService(call);
    }

    @PermissionCallback
    private void notificationsThenStartCallback(PluginCall call) {
        // Even if the user denies POST_NOTIFICATIONS, still explain clearly and keep
        // Android's behavior transparent without crashing.
        launchForegroundService(call);
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        try {
            Intent stopIntent = new Intent(getContext(), NovaAssistantService.class);
            stopIntent.setAction(NovaAssistantService.ACTION_STOP);
            getContext().stopService(stopIntent);
        } catch (Exception ignored) {
            // Service may already be stopped.
        }

        JSObject result = buildStatusObject(null);
        result.put("active", false);
        result.put("stopped", true);
        call.resolve(result);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(new JSObject().put("opened", true));
        } catch (Exception e) {
            call.reject("Unable to open app settings: " + e.getMessage());
        }
    }

    private void launchForegroundService(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), NovaAssistantService.class);
            intent.setAction(NovaAssistantService.ACTION_START);
            ContextCompat.startForegroundService(getContext(), intent);

            String note = !NotificationHelper.hasNotificationPermission(getContext())
                ? "Service started, but notification permission is disabled. Enable notifications so the ongoing indicator is visible."
                : null;

            JSObject result = buildStatusObject(note);
            result.put("started", true);
            result.put("active", true);
            if (result.optLong("startedAt", 0L) == 0L) {
                result.put("startedAt", System.currentTimeMillis());
            }
            call.resolve(result);
        } catch (SecurityException se) {
            JSObject result = buildStatusObject(
                "Android denied foreground service start. Check Microphone and Notification permissions."
            );
            result.put("started", false);
            call.resolve(result);
        } catch (IllegalStateException ise) {
            JSObject result = buildStatusObject(
                "Android 12+ blocked starting this service from the background. Open NOVA and try again."
            );
            result.put("started", false);
            call.resolve(result);
        } catch (Exception e) {
            JSObject result = buildStatusObject(
                "Could not start assistant service: " + e.getMessage()
            );
            result.put("started", false);
            call.resolve(result);
        }
    }

    private JSObject buildStatusObject(String messageOverride) {
        JSObject obj = new JSObject();
        obj.put("platform", "android");
        obj.put("active", NovaAssistantService.isRunning());
        obj.put("startedAt", NovaAssistantService.getStartedAtMs());
        obj.put("sdkInt", Build.VERSION.SDK_INT);
        obj.put("micPermission", resolveMicState());
        obj.put("notificationPermission", resolveNotificationState());
        obj.put("wakeWordSupported", false);
        obj.put("recordingAudio", false);
        obj.put("foregroundType", "microphone");

        String error = messageOverride != null ? messageOverride : NovaAssistantService.getLastError();
        if (error != null && !error.isEmpty()) {
            obj.put("message", error);
        }
        return obj;
    }

    private String resolveMicState() {
        if (NovaAssistantService.hasMicrophonePermission(getContext())) {
            return "granted";
        }
        PermissionState state = getPermissionState("microphone");
        if (state == PermissionState.DENIED) return "denied";
        return "prompt";
    }

    private String resolveNotificationState() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (NotificationHelper.hasNotificationPermission(getContext())) {
                return "granted";
            }
            PermissionState state = getPermissionState("notifications");
            if (state == PermissionState.DENIED) return "denied";
            return "prompt";
        }
        return NotificationHelper.hasNotificationPermission(getContext()) ? "granted" : "denied";
    }
}
