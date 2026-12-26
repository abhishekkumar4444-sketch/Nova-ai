# NOVA AI Offline Wake-Word Model Directory

Place your offline **"Hey NOVA"** wake-word model files here before building the Android APK.
No API keys or secrets should ever be committed into `src/` or `assets/`.

## Option A (Recommended — Open-Source, Zero API Key): Sherpa-ONNX KWS
Download `sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01` (Apache 2.0) and copy:
- `encoder.onnx` (or `encoder.int8.onnx`)
- `decoder.onnx`
- `joiner.onnx` (or `joiner.int8.onnx`)
- `tokens.txt`
- `bpe.model`
- `keywords.txt` (copy from `keywords.template.txt` and adjust BPE tokens)

Also add the Sherpa-ONNX Android AAR/JitPack dependency in `android/app/build.gradle`
and wire your `SherpaOnnxWakeWordEngine` implementation of `WakeWordEngine.java`.

## Option B (Commercial Freemium): Picovoice Porcupine
1. Generate `hey_nova_android.ppn` in the Picovoice Console and copy it here.
2. Provide `PORCUPINE_ACCESS_KEY` securely via `android/local.properties` or a
   GitHub Actions secret injected into `BuildConfig` — never inside frontend JS.
3. Add `ai.picovoice:porcupine-android` in `android/app/build.gradle` and implement
   `WakeWordEngine.java`.

Until compatible model assets and the engine runtime binary are bundled, NOVA AI
reports **Model Missing** honestly and never fakes wake-word detection using
unrestricted `SpeechRecognizer` restarts.
