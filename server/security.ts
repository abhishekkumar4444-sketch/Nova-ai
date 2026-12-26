import type { NextFunction, Request, Response } from 'express';

export type SupportedLanguage = 'en-IN' | 'hi-IN' | 'en-US';

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ValidatedChatRequest {
  message: string;
  language: SupportedLanguage;
  history: ChatHistoryTurn[];
}

const ALLOWED_LANGUAGES = new Set<SupportedLanguage>(['en-IN', 'hi-IN', 'en-US']);
const MAX_MESSAGE_LENGTH = 1200;
const MAX_HISTORY_TURNS = 8;
const MAX_HISTORY_TEXT_LENGTH = 1000;

export const CHAT_RATE_LIMIT_MAX = 20;
export const STATUS_RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

function getClientKey(req: Request, scope: string): string {
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.socket.remoteAddress || 'unknown';
  return `${scope}:${rawIp}`;
}

export function createRateLimiter(scope: string, maxRequests: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    // Opportunistic pruning so memory stays bounded under varied IPs.
    if (buckets.size > 2000) {
      for (const [k, v] of buckets) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }

    const key = getClientKey(req, scope);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSec} seconds and try again.`,
        code: 'RATE_LIMITED',
        retryable: true,
      });
      return;
    }

    next();
  };
}

export function securityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
}

function parseAllowedOrigins(): Set<string> {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const defaults = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
  ];
  if (process.env.APP_URL) {
    try {
      defaults.push(new URL(process.env.APP_URL).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }
  return new Set([...defaults, ...configured]);
}

export function corsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const origin = req.headers.origin;
  const allowedOrigins = parseAllowedOrigins();

  if (typeof origin === 'string' && origin.length > 0) {
    const requestHost = req.headers['x-forwarded-host'] || req.headers.host;
    let sameHost = false;
    if (typeof requestHost === 'string') {
      try {
        sameHost = new URL(origin).host === requestHost.split(',')[0].trim();
      } catch {
        sameHost = false;
      }
    }

    if (sameHost || allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '600');
    } else if (req.method === 'OPTIONS') {
      res.status(403).json({ error: 'Origin not allowed.', code: 'CORS_DENIED' });
      return;
    }
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}

export function optionalBearerAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const expectedToken = (process.env.NOVA_BACKEND_TOKEN || '').trim();
  if (!expectedToken) {
    next();
    return;
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Backend authentication required.',
      code: 'BACKEND_AUTH_REQUIRED',
      retryable: false,
    });
    return;
  }

  const provided = authHeader.slice('Bearer '.length).trim();
  if (provided.length !== expectedToken.length || !timingSafeEqualString(provided, expectedToken)) {
    res.status(403).json({
      error: 'Invalid backend authentication token.',
      code: 'BACKEND_AUTH_INVALID',
      retryable: false,
    });
    return;
  }

  next();
}

function timingSafeEqualString(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function validateChatRequest(
  body: unknown,
): { ok: true; value: ValidatedChatRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const rawMessage = record.message;
  if (typeof rawMessage !== 'string') {
    return { ok: false, error: 'message must be a string.' };
  }

  const message = rawMessage.trim();
  if (!message) {
    return { ok: false, error: 'Please provide a non-empty message.' };
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Message is too long (maximum ${MAX_MESSAGE_LENGTH} characters).`,
    };
  }

  const rawLang = typeof record.language === 'string' ? record.language : 'en-IN';
  if (!ALLOWED_LANGUAGES.has(rawLang as SupportedLanguage)) {
    return { ok: false, error: 'Unsupported language. Use en-IN, hi-IN, or en-US.' };
  }
  const language = rawLang as SupportedLanguage;

  const history: ChatHistoryTurn[] = [];
  if (record.history !== undefined) {
    if (!Array.isArray(record.history)) {
      return { ok: false, error: 'history must be an array.' };
    }
    const recent = record.history.slice(-MAX_HISTORY_TURNS);
    for (const item of recent) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      const role = entry.role;
      const text = typeof entry.text === 'string' ? entry.text.trim() : '';
      if ((role === 'user' || role === 'assistant') && text.length > 0) {
        history.push({
          role,
          text: text.slice(0, MAX_HISTORY_TEXT_LENGTH),
        });
      }
    }
  }

  return {
    ok: true,
    value: { message, language, history },
  };
}
