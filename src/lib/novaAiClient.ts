import type {
  AiBackendStatus,
  AiChatTurn,
  AssistantLanguage,
  CommandHistoryItem,
} from '../types/nova';

export interface AiChatResponse {
  reply: string;
  model: string;
  language: AssistantLanguage;
  executedDeviceAction: boolean;
}

export class NovaAiClientError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(
    message: string,
    code: string,
    retryable: boolean,
    status?: number,
  ) {
    super(message);
    this.name = 'NovaAiClientError';
    this.code = code;
    this.retryable = retryable;
    this.status = status;
  }
}

export function getNovaApiBaseUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_NOVA_API_BASE_URL === 'string'
      ? import.meta.env.VITE_NOVA_API_BASE_URL.trim()
      : '';
  return configured.replace(/\/+$/, '');
}

export function getNovaApiTargetLabel(): string {
  const base = getNovaApiBaseUrl();
  if (!base) return 'Same-origin /api';
  try {
    return new URL(base).host;
  } catch {
    return base;
  }
}

function resolveApiUrl(path: string): string {
  const base = getNovaApiBaseUrl();
  return `${base}${path}`;
}

/**
 * Builds up to the last 8 sanitized conversational turns from local history
 * so Gemini can answer follow-up questions without sending unrelated device logs.
 */
export function buildRecentAiContext(
  history: CommandHistoryItem[],
  maxTurns = 8,
): AiChatTurn[] {
  const aiItems = history
    .filter((item) => item.kind === 'ai_chat' && !item.aiError && item.success !== false)
    .slice(0, Math.floor(maxTurns / 2))
    .reverse();

  const turns: AiChatTurn[] = [];
  for (const item of aiItems) {
    const userText = item.transcript.trim();
    const replyText = item.reply.trim();
    if (userText && replyText) {
      turns.push({ role: 'user', text: userText.slice(0, 1000) });
      turns.push({ role: 'assistant', text: replyText.slice(0, 1000) });
    }
  }
  return turns.slice(-maxTurns);
}

export async function fetchAiBackendStatus(
  signal?: AbortSignal,
): Promise<AiBackendStatus> {
  const target = getNovaApiTargetLabel();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      state: 'offline',
      configured: false,
      model: 'gemini-helium',
      rateLimitPerMinute: 0,
      requiresAuth: false,
      target,
      message: 'Device is offline. Local voice commands still work.',
    };
  }

  try {
    const response = await fetch(resolveApiUrl('/api/ai/status'), {
      method: 'GET',
      signal,
    });
    if (!response.ok) {
      return {
        state: 'unreachable',
        configured: false,
        model: 'gemini-helium',
        rateLimitPerMinute: 0,
        requiresAuth: false,
        target,
        message: `Backend returned HTTP ${response.status}. Check server deployment.`,
      };
    }
    const data = (await response.json()) as {
      configured?: boolean;
      model?: string;
      rateLimitPerMinute?: number;
      requiresAuth?: boolean;
    };
    const configured = Boolean(data.configured);
    return {
      state: configured ? 'connected' : 'not-configured',
      configured,
      model: typeof data.model === 'string' ? data.model : 'gemini-helium',
      rateLimitPerMinute:
        typeof data.rateLimitPerMinute === 'number' ? data.rateLimitPerMinute : 20,
      requiresAuth: Boolean(data.requiresAuth),
      target,
      message: configured
        ? 'Secure server-side Gemini proxy is ready.'
        : 'Server reached, but GEMINI_API_KEY is not configured on the backend yet.',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      state: 'unreachable',
      configured: false,
      model: 'gemini-helium',
      rateLimitPerMinute: 0,
      requiresAuth: false,
      target,
      message:
        'Could not reach the NOVA AI backend. In an APK, set VITE_NOVA_API_BASE_URL to your deployed server.',
    };
  }
}

export async function askNovaAi(params: {
  message: string;
  language: AssistantLanguage;
  history: AiChatTurn[];
  signal?: AbortSignal;
}): Promise<AiChatResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NovaAiClientError(
      'You are offline. Reconnect to ask Gemini AI — local commands still work offline.',
      'OFFLINE',
      true,
    );
  }

  let response: Response;
  try {
    response = await fetch(resolveApiUrl('/api/ai/chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: params.message,
        language: params.language,
        history: params.history,
      }),
      signal: params.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new NovaAiClientError(
      'Network error while reaching the NOVA AI backend. Check your connection or backend URL and retry.',
      'NETWORK_ERROR',
      true,
    );
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const errorMsg =
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error
        : `AI request failed with HTTP ${response.status}.`;
    const code =
      typeof payload.code === 'string' ? payload.code : `HTTP_${response.status}`;
    const retryable =
      typeof payload.retryable === 'boolean'
        ? payload.retryable
        : response.status >= 500 || response.status === 429;
    throw new NovaAiClientError(errorMsg, code, retryable, response.status);
  }

  const reply = typeof payload.reply === 'string' ? payload.reply.trim() : '';
  if (!reply) {
    throw new NovaAiClientError(
      'The backend returned an empty AI reply. Please retry.',
      'EMPTY_RESPONSE',
      true,
      response.status,
    );
  }

  return {
    reply,
    model: typeof payload.model === 'string' ? payload.model : 'gemini-helium',
    language: params.language,
    executedDeviceAction: false,
  };
}
