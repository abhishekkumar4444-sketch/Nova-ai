import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  generateNovaReply,
  getActiveGeminiModel,
  isGeminiConfigured,
  NovaAiServiceError,
} from './server/geminiService.ts';
import {
  CHAT_RATE_LIMIT_MAX,
  corsMiddleware,
  createRateLimiter,
  optionalBearerAuth,
  securityHeaders,
  STATUS_RATE_LIMIT_MAX,
  validateChatRequest,
} from './server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'nova-ai-backend',
      timestamp: Date.now(),
    });
  });

  app.get(
    '/api/ai/status',
    createRateLimiter('status', STATUS_RATE_LIMIT_MAX),
    (_req, res) => {
      res.json({
        configured: isGeminiConfigured(),
        model: getActiveGeminiModel(),
        rateLimitPerMinute: CHAT_RATE_LIMIT_MAX,
        requiresAuth: Boolean((process.env.NOVA_BACKEND_TOKEN || '').trim()),
      });
    },
  );

  app.post(
    '/api/ai/chat',
    createRateLimiter('chat', CHAT_RATE_LIMIT_MAX),
    optionalBearerAuth,
    async (req, res) => {
      const validation = validateChatRequest(req.body);
      if (!validation.ok) {
        res.status(400).json({
          error: validation.error,
          code: 'VALIDATION_ERROR',
          retryable: false,
        });
        return;
      }

      try {
        const result = await generateNovaReply(validation.value);
        res.json({
          reply: result.reply,
          model: result.model,
          language: validation.value.language,
          executedDeviceAction: false,
        });
      } catch (err) {
        if (err instanceof NovaAiServiceError) {
          res.status(err.status).json({
            error: err.message,
            code: err.code,
            retryable: err.retryable,
          });
          return;
        }
        res.status(500).json({
          error: 'Internal server error while processing AI request.',
          code: 'INTERNAL_ERROR',
          retryable: true,
        });
      }
    },
  );

  // Unknown API routes return JSON 404 instead of SPA HTML.
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found.',
      code: 'NOT_FOUND',
      retryable: false,
    });
  });

  // Malformed JSON body handler (avoids leaking stack traces).
  app.use(
    (
      err: Error & { status?: number },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err && err.status === 400 && err.message.includes('JSON')) {
        res.status(400).json({
          error: 'Invalid JSON request body.',
          code: 'INVALID_JSON',
          retryable: false,
        });
        return;
      }
      next(err);
    },
  );

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `NOVA server listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start NOVA server:', err);
  process.exit(1);
});
