import { GoogleGenAI } from '@google/genai';
import type { ChatHistoryTurn, SupportedLanguage } from './security.ts';

const DEFAULT_MODEL = 'gemini-helium';
const ALLOWED_MODELS = new Set<string>([
  'gemini-helium',
  'gemini-3.5-flash-lite',
]);

const REQUEST_TIMEOUT_MS = 25_000;

export class NovaAiServiceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(
    message: string,
    status: number,
    code: string,
    retryable: boolean,
  ) {
    super(message);
    this.name = 'NovaAiServiceError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export function getActiveGeminiModel(): string {
  const requested = (process.env.GEMINI_MODEL || '').trim();
  if (requested && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return DEFAULT_MODEL;
}

export function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function createClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new NovaAiServiceError(
      'Gemini AI is not configured on the server yet. Add GEMINI_API_KEY to the server environment (or Settings > Secrets) and restart.',
      503,
      'NOT_CONFIGURED',
      false,
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildSystemInstruction(language: SupportedLanguage): string {
  const langRule =
    language === 'hi-IN'
      ? 'Respond primarily in natural Hindi (Devanagari script).'
      : language === 'en-IN'
        ? 'Respond in clear, friendly Hinglish (natural mix of Hindi and English in Latin script).'
        : 'Respond in clear, natural English.';

  return [
    'You are NOVA, a helpful, concise personal voice assistant.',
    langRule,
    'Keep answers direct, accurate, and comfortable to read aloud (usually 1-4 short sentences unless the user asks for detail).',
    'Strict safety rules:',
    '1. Never claim that you set an alarm, created a reminder, placed a call, sent a message, opened an app, or modified tasks — only the device’s local command router can do that after explicit confirmation.',
    '2. If the user asks you to perform a phone action you cannot execute directly, clearly tell them which local NOVA command to try and confirm honestly that no action was executed yet.',
    '3. Do not generate instructions claiming your code will execute automatically on the phone.',
    '4. When unsure of a current real-time fact, say so honestly instead of guessing.',
  ].join('\n');
}

function buildConversationInput(
  message: string,
  history: ChatHistoryTurn[],
) {
  if (history.length === 0) {
    return message;
  }

  const turns = history.map((turn) =>
    turn.role === 'user'
      ? {
          type: 'user_input' as const,
          content: [{ type: 'text' as const, text: turn.text }],
        }
      : {
          type: 'model_output' as const,
          content: [{ type: 'text' as const, text: turn.text }],
        },
  );

  turns.push({
    type: 'user_input' as const,
    content: [{ type: 'text' as const, text: message }],
  });

  return turns;
}

function mapGeminiError(err: unknown): NovaAiServiceError {
  if (err instanceof NovaAiServiceError) {
    return err;
  }

  const statusCode =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : typeof (err as { code?: unknown })?.code === 'number'
        ? (err as { code: number }).code
        : 0;
  const rawMessage =
    err instanceof Error ? err.message : 'Unexpected Gemini API error.';
  const upper = rawMessage.toUpperCase();

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('UNAUTHENTICATED')
  ) {
    return new NovaAiServiceError(
      'Gemini authentication failed. Verify GEMINI_API_KEY in the server environment or Settings > Secrets.',
      502,
      'AUTH_ERROR',
      false,
    );
  }

  if (statusCode === 429 || upper.includes('RESOURCE_EXHAUSTED')) {
    return new NovaAiServiceError(
      'Gemini rate limit or quota exceeded. Wait a moment and retry, or check your API plan.',
      429,
      'QUOTA_EXCEEDED',
      true,
    );
  }

  if (statusCode === 404 || upper.includes('NOT_FOUND')) {
    return new NovaAiServiceError(
      'The configured Gemini model is unavailable. Check GEMINI_MODEL on the backend server.',
      502,
      'MODEL_UNAVAILABLE',
      false,
    );
  }

  if (statusCode === 400 || upper.includes('INVALID_ARGUMENT')) {
    return new NovaAiServiceError(
      'Gemini rejected the request format. Please rephrase and try again.',
      400,
      'INVALID_REQUEST',
      false,
    );
  }

  if (upper.includes('ABORT') || upper.includes('TIMEOUT') || statusCode === 504) {
    return new NovaAiServiceError(
      'Gemini took too long to respond. Please check your network and retry.',
      504,
      'TIMEOUT',
      true,
    );
  }

  if (statusCode >= 500 || upper.includes('UNAVAILABLE') || upper.includes('INTERNAL')) {
    return new NovaAiServiceError(
      'Gemini service is temporarily unavailable. Please retry in a few seconds.',
      503,
      'UPSTREAM_UNAVAILABLE',
      true,
    );
  }

  return new NovaAiServiceError(
    'Unable to reach Gemini AI right now. Check server connectivity and retry.',
    502,
    'UPSTREAM_ERROR',
    true,
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Request timed out (ABORT)')),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateNovaReply(params: {
  message: string;
  language: SupportedLanguage;
  history: ChatHistoryTurn[];
}): Promise<{ reply: string; model: string }> {
  const ai = createClient();
  const model = getActiveGeminiModel();
  const input = buildConversationInput(params.message, params.history);
  const systemInstruction = buildSystemInstruction(params.language);

  let lastError: NovaAiServiceError | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: 'minimal',
          },
          store: false,
        }),
        REQUEST_TIMEOUT_MS,
      );

      const text = (interaction.output_text || '').trim();
      if (!text) {
        throw new NovaAiServiceError(
          'Gemini returned an empty response. Please try asking again.',
          502,
          'EMPTY_RESPONSE',
          true,
        );
      }

      return { reply: text, model };
    } catch (err) {
      const mapped = mapGeminiError(err);
      lastError = mapped;
      const shouldRetry =
        attempt === 0 &&
        mapped.retryable &&
        (mapped.code === 'UPSTREAM_UNAVAILABLE' || mapped.code === 'TIMEOUT');
      if (!shouldRetry) {
        throw mapped;
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
  }

  throw (
    lastError ??
    new NovaAiServiceError(
      'Unable to complete the Gemini request.',
      502,
      'UPSTREAM_ERROR',
      true,
    )
  );
}
