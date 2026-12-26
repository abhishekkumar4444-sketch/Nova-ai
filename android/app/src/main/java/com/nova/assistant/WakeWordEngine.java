package com.nova.assistant;

import android.content.Context;

/**
 * Pluggable offline wake-word engine contract for NOVA AI ("Hey NOVA").
 * Implementations should use a genuine on-device keyword spotting engine such as
 * Sherpa-ONNX KWS (Apache 2.0, zero API key) or Picovoice Porcupine (.ppn + secret AccessKey).
 *
 * Never implement this interface with unrestricted continuous SpeechRecognizer restarts.
 */
public interface WakeWordEngine {

    interface DetectionCallback {
        void onWakeWordDetected(String phrase, float confidence);
        void onEngineError(String message);
    }

    String getEngineId();

    boolean start(Context context, float sensitivity, DetectionCallback callback);

    void stop();

    void setSensitivity(float sensitivity);

    boolean isRunning();
}
