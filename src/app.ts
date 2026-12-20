import { toNodeHandler } from 'better-auth/node';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { getAuth } from './lib/auth.js';
import { AppError, sendError } from './lib/http-error.js';
import { postStripeWebhook } from './modules/payment/payment.controller.js';
import apiRouter from './routes/index.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server / curl requests (no origin) and configured trusted origins.
        if (!origin || env.TRUSTED_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_FORBIDDEN', `Origin ${origin} is not allowed.`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // Mount Better Auth BEFORE body parsers so raw streams remain intact.
  const auth = getAuth();
  app.all('/api/auth/{*splat}', toNodeHandler(auth));

  // Mount Stripe raw-body webhook BEFORE express.json() per PROJECT_SPEC.md Section 4.4.
  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json' }),
    postStripeWebhook
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      success: true,
      message: 'NexWaste API is running',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', apiRouter);

  app.use((_req: Request, res: Response) => {
    sendError(res, 404, 'NOT_FOUND', 'Route not found.');
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      sendError(res, err.statusCode, err.code, err.message, err.details);
      return;
    }

    if (err instanceof multer.MulterError) {
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Image exceeds the maximum allowed size of 5MB.'
          : err.message;
      sendError(res, 400, 'UPLOAD_VALIDATION_ERROR', message);
      return;
    }

    if (err instanceof ZodError) {
      const details = err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        details[0]?.message ?? 'Invalid request payload.',
        details
      );
      return;
    }

    if (err instanceof mongoose.Error.CastError) {
      sendError(res, 400, 'INVALID_ID', `Invalid value for ${err.path}.`);
      return;
    }

    if (err instanceof mongoose.Error.ValidationError) {
      const messages = Object.values(err.errors).map((e) => e.message);
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        messages[0] ?? 'Database validation failed.',
        messages
      );
      return;
    }

    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 11000
    ) {
      const keyValue = (err as { keyValue?: Record<string, unknown> }).keyValue;
      const field = keyValue ? Object.keys(keyValue)[0] : 'field';
      sendError(
        res,
        409,
        'DUPLICATE_KEY',
        `A record with this ${field} already exists.`
      );
      return;
    }

    console.error('[Server Error]', err);
    const message =
      env.NODE_ENV === 'production'
        ? 'Internal server error.'
        : err instanceof Error
          ? err.message
          : 'Internal server error.';
    sendError(res, 500, 'INTERNAL_SERVER_ERROR', message);
  });

  return app;
}
