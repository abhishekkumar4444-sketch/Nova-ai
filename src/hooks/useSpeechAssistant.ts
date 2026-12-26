import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AssistantLanguage,
  AssistantStatus,
  MicPermissionState,
  NovaSettings,
} from '../types/nova';

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface UseSpeechAssistantOptions {
  settings: NovaSettings;
  onFinalTranscript: (transcript: string) => void;
}

export function useSpeechAssistant({
  settings,
  onFinalTranscript,
}: UseSpeechAssistantOptions) {
  const [status, setStatus] = useState<AssistantStatus>('idle');
  const [permission, setPermission] = useState<MicPermissionState>(() =>
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
      ? 'prompt'
      : 'unsupported',
  );
  const [speechSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [ttsSupported] = useState<boolean>(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const levelRef = useRef<number>(0);
  const finalReceivedRef = useRef<boolean>(false);
  const emergencyStoppedRef = useRef<boolean>(false);
  const statusRef = useRef<AssistantStatus>('idle');
  const sessionIdRef = useRef<number>(0);
  const onFinalRef = useRef(onFinalTranscript);
  const settingsRef = useRef(settings);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Query browser microphone permission status safely
  useEffect(() => {
    let active = true;
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      setPermission('unsupported');
      return;
    }

    if (typeof navigator.permissions?.query === 'function') {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((permStatus) => {
          if (!active) return;
          setPermission(permStatus.state as MicPermissionState);
          permStatus.onchange = () => {
            if (active) setPermission(permStatus.state as MicPermissionState);
          };
        })
        .catch(() => {
          // Permissions API not supported for microphone on some mobile browsers
        });
    }

    return () => {
      active = false;
    };
  }, []);

  // Load TTS voices
  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [ttsSupported]);

  const stopAudioMeter = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    dataArrayRef.current = null;
    levelRef.current = 0;
  }, []);

  const startAudioMeter = useCallback(async (): Promise<boolean> => {
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      setPermission('unsupported');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setPermission('granted');
      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.78;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);
        audioContextRef.current = ctx;
        analyserRef.current = analyser;
        dataArrayRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      }
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setPermission('denied');
        setStatus('permission-needed');
        setErrorMessage(
          'Microphone permission denied. Allow microphone access in your browser site settings, or type commands below.',
        );
      } else {
        setErrorMessage(
          'Could not access your microphone on this device. You can still test every command using the text box below.',
        );
        setStatus('error');
      }
      return false;
    }
  }, []);

  const sampleWaveform = useCallback((): { bars: number[]; level: number } => {
    const analyser = analyserRef.current;
    const buffer = dataArrayRef.current;
    if (!analyser || !buffer) {
      return { bars: [], level: levelRef.current };
    }
    analyser.getByteFrequencyData(buffer);
    let sum = 0;
    const bars: number[] = [];
    for (let i = 0; i < buffer.length; i++) {
      const normalized = buffer[i] / 255;
      sum += normalized;
      bars.push(normalized);
    }
    const level = buffer.length ? sum / buffer.length : 0;
    levelRef.current = level;
    return { bars, level };
  }, []);

  const requestPermission = useCallback(async () => {
    setErrorMessage(null);
    const ok = await startAudioMeter();
    if (ok) {
      // Release stream immediately so mic indicator turns off until user taps Push-to-Talk
      stopAudioMeter();
      setStatus('idle');
    }
    return ok;
  }, [startAudioMeter, stopAudioMeter]);

  const stopAll = useCallback(() => {
    // Invalidate any in-flight startListening() promises and pending callbacks
    sessionIdRef.current += 1;
    finalReceivedRef.current = true;

    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore already stopped
      }
    }
    if (ttsSupported) {
      window.speechSynthesis.cancel();
    }
    stopAudioMeter();
    setInterimTranscript('');
    setStatus('idle');
  }, [stopAudioMeter, ttsSupported]);

  /**
   * Emergency Stop Listening:
   * Immediately halts speech recognition, cancels pending callbacks, releases
   * microphone streams/AudioContext, silences TTS, and blocks any automatic restart
   * until the user explicitly taps the microphone button again.
   */
  const emergencyStop = useCallback(() => {
    emergencyStoppedRef.current = true;
    setErrorMessage(null);
    stopAll();
  }, [stopAll]);

  const stopSpeaking = useCallback(() => {
    if (ttsSupported) {
      window.speechSynthesis.cancel();
    }
    setStatus((prev) => (prev === 'responding' ? 'idle' : prev));
  }, [ttsSupported]);

  const speak = useCallback(
    (text: string, overrideLang?: AssistantLanguage) => {
      const current = settingsRef.current;
      // Never speak over an active microphone capture session.
      if (statusRef.current === 'listening' || recognitionRef.current) {
        return;
      }
      if (!ttsSupported || !current.ttsEnabled) {
        setStatus('idle');
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const targetLang = overrideLang ?? current.language;
      utterance.lang = targetLang;
      utterance.rate = current.ttsRate;
      utterance.pitch = current.ttsPitch;

      const available = window.speechSynthesis.getVoices();
      const chosen =
        available.find((v) => current.voiceURI && v.voiceURI === current.voiceURI) ??
        available.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ??
        available.find((v) =>
          v.lang.toLowerCase().startsWith(targetLang.split('-')[0].toLowerCase()),
        );
      if (chosen) utterance.voice = chosen;

      utterance.onstart = () => setStatus('responding');
      utterance.onend = () => setStatus('idle');
      utterance.onerror = () => setStatus('idle');

      setStatus('responding');
      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported],
  );

  const startListening = useCallback(async () => {
    // Only an explicit user tap clears the emergency-stop guard.
    emergencyStoppedRef.current = false;
    const mySessionId = ++sessionIdRef.current;

    setErrorMessage(null);
    setInterimTranscript('');
    finalReceivedRef.current = false;

    if (ttsSupported) {
      window.speechSynthesis.cancel();
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatus('error');
      setErrorMessage(
        'Speech recognition is not supported in this browser. Try Chrome on Android/desktop, or type your command below.',
      );
      return;
    }

    // Request mic stream for real waveform visualization & clear permission handling
    const hasMic = await startAudioMeter();
    if (!hasMic) return;

    // Abort immediately if Emergency Stop fired while waiting for mic permission.
    if (emergencyStoppedRef.current || sessionIdRef.current !== mySessionId) {
      stopAudioMeter();
      setStatus('idle');
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = settingsRef.current.language;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        if (emergencyStoppedRef.current || sessionIdRef.current !== mySessionId) {
          stopAll();
          return;
        }
        setStatus('listening');
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript ?? '';
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interim += piece;
          }
        }
        setInterimTranscript(interim || finalText);

        if (finalText.trim()) {
          finalReceivedRef.current = true;
          setInterimTranscript('');
          setStatus('processing');
          stopAudioMeter();
          onFinalRef.current(finalText.trim());
        }
      };

      recognition.onerror = (event) => {
        stopAudioMeter();
        recognitionRef.current = null;
        if (event.error === 'aborted') {
          setStatus('idle');
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setPermission('denied');
          setStatus('permission-needed');
          setErrorMessage(
            'Microphone access was blocked. Enable it in browser settings or use the text command bar.',
          );
          return;
        }
        if (event.error === 'no-speech') {
          setStatus('idle');
          setErrorMessage('No speech detected. Tap the microphone and speak clearly.');
          return;
        }
        setStatus('error');
        setErrorMessage(
          `Speech recognition error (${event.error}). Check your connection or type your command below.`,
        );
      };

      recognition.onend = () => {
        stopAudioMeter();
        recognitionRef.current = null;
        if (!finalReceivedRef.current) {
          setStatus((prev) => (prev === 'listening' ? 'idle' : prev));
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      stopAudioMeter();
      setStatus('error');
      setErrorMessage(
        'Unable to start speech recognition right now. Please tap again or type your command.',
      );
    }
  }, [startAudioMeter, stopAudioMeter, ttsSupported]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }
    stopAudioMeter();
  }, [stopAudioMeter]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      stopAudioMeter();
    };
  }, [stopAudioMeter]);

  return {
    status,
    setStatus,
    permission,
    speechSupported,
    ttsSupported,
    voices,
    interimTranscript,
    errorMessage,
    setErrorMessage,
    requestPermission,
    startListening,
    stopListening,
    stopSpeaking,
    stopAll,
    emergencyStop,
    speak,
    sampleWaveform,
  };
}
