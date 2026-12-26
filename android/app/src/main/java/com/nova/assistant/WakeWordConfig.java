package com.nova.assistant;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Inspects android assets/wakeword/ for a compatible offline "Hey NOVA" model and
 * persists user wake-word preferences (enabled toggle & sensitivity).
 * Never stores secrets or API keys and never auto-starts listening after reboot.
 */
public final class WakeWordConfig {
    public static final String WAKE_PHRASE = "Hey NOVA";
    public static final String ASSETS_DIR = "wakeword";
    public static final String ENGINE_SHERPA_ONNX = "sherpa-onnx-kws";
    public static final String ENGINE_PORCUPINE = "picovoice-porcupine";

    private static final String PREFS_NAME = "nova_wake_word_prefs";
    private static final String KEY_ENABLED = "wake_word_enabled";
    private static final String KEY_SENSITIVITY = "wake_word_sensitivity";

    public static final float DEFAULT_SENSITIVITY = 0.5f;
    public static final float MIN_SENSITIVITY = 0.1f;
    public static final float MAX_SENSITIVITY = 0.9f;

    public static final class ModelInspection {
        public final String engine;
        public final boolean modelReady;
        public final List<String> missingFiles;
        public final String detail;

        public ModelInspection(
            String engine,
            boolean modelReady,
            List<String> missingFiles,
            String detail
        ) {
            this.engine = engine;
            this.modelReady = modelReady;
            this.missingFiles = missingFiles;
            this.detail = detail;
        }
    }

    private WakeWordConfig() {}

    public static boolean isEnabled(Context context) {
        return getPrefs(context).getBoolean(KEY_ENABLED, false);
    }

    public static void setEnabled(Context context, boolean enabled) {
        getPrefs(context).edit().putBoolean(KEY_ENABLED, enabled).apply();
    }

    public static float getSensitivity(Context context) {
        float value = getPrefs(context).getFloat(KEY_SENSITIVITY, DEFAULT_SENSITIVITY);
        return clampSensitivity(value);
    }

    public static void setSensitivity(Context context, float sensitivity) {
        getPrefs(context).edit().putFloat(KEY_SENSITIVITY, clampSensitivity(sensitivity)).apply();
    }

    public static float clampSensitivity(float value) {
        if (Float.isNaN(value)) return DEFAULT_SENSITIVITY;
        if (value < MIN_SENSITIVITY) return MIN_SENSITIVITY;
        if (value > MAX_SENSITIVITY) return MAX_SENSITIVITY;
        return value;
    }

    public static ModelInspection inspectModels(Context context) {
        Set<String> present = new HashSet<>();
        try {
            String[] files = context.getAssets().list(ASSETS_DIR);
            if (files != null) {
                present.addAll(Arrays.asList(files));
            }
        } catch (IOException ignored) {
            // Directory missing or unreadable — handled cleanly below.
        }

        // Check Option A: Sherpa-ONNX KWS (recommended open-source, zero API key)
        boolean hasEncoder = present.contains("encoder.onnx") || present.contains("encoder.int8.onnx");
        boolean hasDecoder = present.contains("decoder.onnx") || present.contains("decoder.int8.onnx");
        boolean hasJoiner = present.contains("joiner.onnx") || present.contains("joiner.int8.onnx");
        boolean hasTokens = present.contains("tokens.txt");
        boolean hasKeywords = present.contains("keywords.txt");

        if (hasEncoder && hasDecoder && hasJoiner && hasTokens && hasKeywords) {
            return new ModelInspection(
                ENGINE_SHERPA_ONNX,
                true,
                new ArrayList<>(),
                "Sherpa-ONNX KWS model files detected in assets/wakeword/."
            );
        }

        // Check Option B: Picovoice Porcupine custom .ppn keyword file
        if (present.contains("hey_nova_android.ppn")) {
            return new ModelInspection(
                ENGINE_PORCUPINE,
                true,
                new ArrayList<>(),
                "Custom hey_nova_android.ppn detected. Ensure PORCUPINE_ACCESS_KEY is configured securely in native BuildConfig."
            );
        }

        List<String> missing = new ArrayList<>();
        if (!hasEncoder) missing.add("encoder.int8.onnx (or encoder.onnx)");
        if (!hasDecoder) missing.add("decoder.onnx");
        if (!hasJoiner) missing.add("joiner.int8.onnx (or joiner.onnx)");
        if (!hasTokens) missing.add("tokens.txt");
        if (!hasKeywords) missing.add("keywords.txt");

        return new ModelInspection(
            ENGINE_SHERPA_ONNX,
            false,
            missing,
            "Custom offline \"Hey NOVA\" model is not bundled yet. Add Sherpa-ONNX KWS files (no API key needed) or hey_nova_android.ppn to android/app/src/main/assets/wakeword/."
        );
    }

    private static SharedPreferences getPrefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }
}
