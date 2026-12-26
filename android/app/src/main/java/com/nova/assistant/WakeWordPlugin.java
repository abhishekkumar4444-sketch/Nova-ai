package com.nova.assistant;

import android.Manifest;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Custom Capacitor plugin exposing Part 6 wake-word controls:
 * - startWakeWord
 * - stopWakeWord
 * - getWakeWordStatus
 * - setWakeWordSensitivity
 * - setCommandSessionActive
 * - playAcknowledgementSound
 *
 * Emits "wakeWordDetected" and "wakeWordStatusChanged" events to the frontend.
 * Honestly reports missing offline model files and never uses continuous SpeechRecognizer restarts.
 */
@CapacitorPlugin(
    name = "NovaWakeWord",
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
public class WakeWordPlugin extends Plugin implements WakeWordManager.Listener {

    @Override
    public void load() {
        WakeWordManager.setListener(this);
    }

    @Override
    protected void handleOnDestroy() {
        WakeWordManager.stopImmediately(getContext(), "Plugin destroyed.");
        WakeWordManager.setListener(null);
        super.handleOnDestroy();
    }

    @Override
    public void onWakeWordDetected(String phrase, float confidence) {
        JSObject data = new JSObject();
        data.put("phrase", phrase);
        data.put("confidence", confidence);
        data.put("timestamp", System.currentTimeMillis());
        notifyListeners("wakeWordDetected", data, true);
    }

    @Override
    public void onWakeWordStatusChanged() {
        notifyListeners("wakeWordStatusChanged", buildStatusObject(), true);
    }

    @PluginMethod
    public void startWakeWord(PluginCall call) {
        // Explicit runtime microphone permission check first.
        if (getPermissionState("microphone") != PermissionState.GRANTED ||
            !NovaAssistantService.hasMicrophonePermission(getContext())) {
            requestPermissionForAlias("microphone", call, "micPermissionForWakeWordCallback");
            return;
        }

        boolean started = WakeWordManager.start(getContext());
        JSObject result = buildStatusObject();
        result.put("started", started);
        notifyListeners("wakeWordStatusChanged", result, true);
        call.resolve(result);
    }

    @PermissionCallback
    private void micPermissionForWakeWordCallback(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED ||
            !NovaAssistantService.hasMicrophonePermission(getContext())) {
            JSObject result = buildStatusObject();
            result.put("started", false);
            result.put("status", WakeWordManager.STATUS_ERROR);
            result.put("message", "Microphone permission denied. Grant Microphone access or use manual Push-to-Talk.");
            call.resolve(result);
            return;
        }

        boolean started = WakeWordManager.start(getContext());
        JSObject result = buildStatusObject();
        result.put("started", started);
        notifyListeners("wakeWordStatusChanged", result, true);
        call.resolve(result);
    }

    @PluginMethod
    public void stopWakeWord(PluginCall call) {
        WakeWordManager.stopImmediately(getContext(), "Wake-word detection stopped.");
        JSObject result = buildStatusObject();
        result.put("stopped", true);
        notifyListeners("wakeWordStatusChanged", result, true);
        call.resolve(result);
    }

    @PluginMethod
    public void getWakeWordStatus(PluginCall call) {
        call.resolve(buildStatusObject());
    }

    @PluginMethod
    public void setWakeWordSensitivity(PluginCall call) {
        Double raw = call.getDouble("sensitivity", (double) WakeWordConfig.DEFAULT_SENSITIVITY);
        float value = raw != null ? raw.floatValue() : WakeWordConfig.DEFAULT_SENSITIVITY;
        WakeWordManager.setSensitivity(getContext(), value);
        call.resolve(buildStatusObject());
    }

    @PluginMethod
    public void setCommandSessionActive(PluginCall call) {
        boolean active = Boolean.TRUE.equals(call.getBoolean("active", false));
        WakeWordManager.setCommandSessionActive(getContext(), active);
        call.resolve(buildStatusObject());
    }

    @PluginMethod
    public void playAcknowledgementSound(PluginCall call) {
        WakeWordManager.playAcknowledgementChime();
        call.resolve(new JSObject().put("played", true));
    }

    private JSObject buildStatusObject() {
        WakeWordConfig.ModelInspection inspection = WakeWordConfig.inspectModels(getContext());
        JSArray missingArr = new JSArray();
        for (String item : inspection.missingFiles) {
            missingArr.put(item);
        }

        JSObject obj = new JSObject();
        obj.put("platform", "android");
        obj.put("engine", inspection.engine);
        obj.put("wakePhrase", WakeWordConfig.WAKE_PHRASE);
        obj.put("status", WakeWordManager.getStatus());
        obj.put("enabled", WakeWordConfig.isEnabled(getContext()));
        obj.put("modelReady", inspection.modelReady);
        obj.put("missingFiles", missingArr);
        obj.put("sensitivity", WakeWordConfig.getSensitivity(getContext()));
        obj.put("commandSessionActive", WakeWordManager.isCommandSessionActive());
        obj.put("lastDetectionAt", WakeWordManager.getLastDetectionMs());
        obj.put("sdkInt", Build.VERSION.SDK_INT);
        obj.put("micPermission", resolveMicState());

        String msg = WakeWordManager.getLastMessage();
        if (msg == null || msg.isEmpty()) {
            msg = inspection.detail;
        }
        obj.put("message", msg);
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
}
