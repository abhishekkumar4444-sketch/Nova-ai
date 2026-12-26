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
 * Custom Capacitor plugin exposing Part 4 + Part 5 + Part 7 controls:
 * - startService / stopService / getServiceStatus
 * - stopListening / getListeningStatus / setListeningState
 * - startBackgroundWakeWord / stopBackgroundWakeWord / getCompatibilityStatus
 * - openAppSettings
 *
 * Emits "assistantStatusChanged" whenever native notification actions, lifecycle
 * visibility changes, or wake-word/memory events update state.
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
public class AssistantServicePlugin extends Plugin implements NovaAssistantService.StatusListener {

    @Override
    public void load() {
        NovaAssistantService.ensureChannels(getContext());
        NovaAssistantService.setStatusListener(this);
        AudioSessionController.setAppInForeground(true);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        AudioSessionController.setAppInForeground(true);
        NovaAssistantService.clearForegroundFallbackPrompt(getContext());
        notifyListeners("assistantStatusChanged", buildStatusObject(null), true);
    }

    @Override
    protected void handleOnPause() {
        AudioSessionController.setAppInForeground(false);
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        NovaAssistantService.setStatusListener(null);
        super.handleOnDestroy();
    }

    @Override
    public void onAssistantStatusChanged() {
        notifyListeners("assistantStatusChanged", buildStatusObject(null), true);
    }

    @PluginMethod
    public void getServiceStatus(PluginCall call) {
        call.resolve(buildStatusObject(null));
    }

    @PluginMethod
    public void getListeningStatus(PluginCall call) {
        call.resolve(buildStatusObject(null));
    }

    @PluginMethod
    public void getCompatibilityStatus(PluginCall call) {
        call.resolve(buildStatusObject(null));
    }

    @PluginMethod
    public void setListeningState(PluginCall call) {
        boolean requested = Boolean.TRUE.equals(call.getBoolean("listening", false));
        boolean allowed = NovaAssistantService.setListeningExplicitly(getContext(), requested);
        String msg = (!allowed && requested)
            ? "Microphone permission is required before listening."
            : null;
        JSObject result = buildStatusObject(msg);
        result.put("updated", allowed);
        call.resolve(result);
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        NovaAssistantService.performEmergencyStopListening(getContext(), "app_emergency_stop");
        JSObject result = buildStatusObject(
            "Emergency stop complete. Microphone released and auto-restart disabled."
        );
        result.put("stoppedListening", true);
        notifyListeners("assistantStatusChanged", result, true);
        call.resolve(result);
    }

    @PluginMethod
    public void startService(PluginCall call) {
        NovaAssistantService.clearLastError();

        if (getPermissionState("microphone") != PermissionState.GRANTED ||
            !NovaAssistantService.hasMicrophonePermission(getContext())) {
            requestPermissionForAlias("microphone", call, "microphonePermissionCallback");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "notificationsThenStartCallback");
            return;
        }

        launchServiceAction(call, NovaAssistantService.ACTION_START);
    }

    @PluginMethod
    public void startBackgroundWakeWord(PluginCall call) {
        NovaAssistantService.clearLastError();

        if (getPermissionState("microphone") != PermissionState.GRANTED ||
            !NovaAssistantService.hasMicrophonePermission(getContext())) {
            requestPermissionForAlias("microphone", call, "micForBackgroundWakeWordCallback");
            return;
        }

        WakeWordConfig.ModelInspection inspection = WakeWordConfig.inspectModels(getContext());
        if (!inspection.modelReady) {
            JSObject result = buildStatusObject(inspection.detail);
            result.put("started", false);
            result.put("backgroundWakeWordEnabled", false);
            result.put("backgroundWakeWordState", NovaAssistantService.STATE_ERROR);
            call.resolve(result);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "notificationsThenBgWakeWordCallback");
            return;
        }

        launchServiceAction(call, NovaAssistantService.ACTION_START_BG_WAKE_WORD);
    }

    @PluginMethod
    public void stopBackgroundWakeWord(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), NovaAssistantService.class);
            intent.setAction(NovaAssistantService.ACTION_STOP_BG_WAKE_WORD);
            getContext().startService(intent);
        } catch (Exception ignored) {
            // Safe if service is not running
            WakeWordManager.stopImmediately(getContext(), "Background wake-word stopped.");
        }

        JSObject result = buildStatusObject("Background wake-word stopped.");
        result.put("backgroundWakeWordEnabled", false);
        result.put("backgroundWakeWordState", NovaAssistantService.STATE_STOPPED);
        notifyListeners("assistantStatusChanged", result, true);
        call.resolve(result);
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

        launchServiceAction(call, NovaAssistantService.ACTION_START);
    }

    @PermissionCallback
    private void micForBackgroundWakeWordCallback(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED ||
            !NovaAssistantService.hasMicrophonePermission(getContext())) {
            JSObject result = buildStatusObject(
                "Microphone permission denied. Background wake-word requires Microphone access."
            );
            result.put("started", false);
            result.put("backgroundWakeWordState", NovaAssistantService.STATE_ERROR);
            call.resolve(result);
            return;
        }

        WakeWordConfig.ModelInspection inspection = WakeWordConfig.inspectModels(getContext());
        if (!inspection.modelReady) {
            JSObject result = buildStatusObject(inspection.detail);
            result.put("started", false);
            result.put("backgroundWakeWordState", NovaAssistantService.STATE_ERROR);
            call.resolve(result);
            return;
        }

        launchServiceAction(call, NovaAssistantService.ACTION_START_BG_WAKE_WORD);
    }

    @PermissionCallback
    private void notificationsThenStartCallback(PluginCall call) {
        launchServiceAction(call, NovaAssistantService.ACTION_START);
    }

    @PermissionCallback
    private void notificationsThenBgWakeWordCallback(PluginCall call) {
        launchServiceAction(call, NovaAssistantService.ACTION_START_BG_WAKE_WORD);
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        NovaAssistantService.performEmergencyStopListening(getContext(), "app_stop_service");
        try {
            Intent stopIntent = new Intent(getContext(), NovaAssistantService.class);
            stopIntent.setAction(NovaAssistantService.ACTION_STOP);
            getContext().stopService(stopIntent);
        } catch (Exception ignored) {
            // Safe for repeated stops
        }

        JSObject result = buildStatusObject(
            "NOVA Assistant Service stopped. Notification removed and microphone released."
        );
        result.put("active", false);
        result.put("listening", false);
        result.put("backgroundWakeWordEnabled", false);
        result.put("backgroundWakeWordState", NovaAssistantService.STATE_STOPPED);
        result.put("stopped", true);
        notifyListeners("assistantStatusChanged", result, true);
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

    private void launchServiceAction(PluginCall call, String action) {
        try {
            Intent intent = new Intent(getContext(), NovaAssistantService.class);
            intent.setAction(action);
            ContextCompat.startForegroundService(getContext(), intent);

            String note = !NotificationHelper.hasNotificationPermission(getContext())
                ? "Service started, but notification permission is disabled. Enable notifications to use Stop Listening and Stop Service from the shade."
                : null;

            JSObject result = buildStatusObject(note);
            result.put("started", true);
            result.put("active", true);
            if (result.optLong("startedAt", 0L) == 0L) {
                result.put("startedAt", System.currentTimeMillis());
            }
            notifyListeners("assistantStatusChanged", result, true);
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
        boolean active = NovaAssistantService.isRunning();
        boolean listening = NovaAssistantService.isListening();
        boolean emergencyStopped = NovaAssistantService.isEmergencyStopped();

        String serviceState = listening
            ? "listening"
            : active
                ? "service-active"
                : "idle";

        JSObject obj = new JSObject();
        obj.put("platform", "android");
        obj.put("active", active);
        obj.put("listening", listening);
        obj.put("emergencyStopped", emergencyStopped);
        obj.put("serviceState", serviceState);
        obj.put("backgroundWakeWordEnabled", NovaAssistantService.isBackgroundWakeWordEnabled());
        obj.put("backgroundWakeWordState", NovaAssistantService.resolveBackgroundWakeWordState());
        obj.put("audioOwner", AudioSessionController.getActiveOwner());
        obj.put("deviceLocked", AudioSessionController.isDeviceLocked(getContext()));
        obj.put("screenInteractive", AudioSessionController.isScreenInteractive(getContext()));
        obj.put("appInForeground", AudioSessionController.isAppInForeground());
        obj.put("foregroundFallbackActive", AudioSessionController.isForegroundFallbackActive());
        obj.put("batteryExemptionRequested", false);
        obj.put("accessibilityUsed", false);
        obj.put("lastStopReason", NovaAssistantService.getLastStopReason());
        obj.put("startedAt", NovaAssistantService.getStartedAtMs());
        obj.put("sdkInt", Build.VERSION.SDK_INT);
        obj.put("micPermission", resolveMicState());
        obj.put("notificationPermission", resolveNotificationState());
        obj.put("wakeWordSupported", WakeWordConfig.inspectModels(getContext()).modelReady);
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
