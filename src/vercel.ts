import type { Express, Request, Response } from 'express';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { initAuth } from './lib/auth.js';

let appPromise: Promise<Express> | null = null;

async function getApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = (async () => {
      await connectDatabase();
      initAuth();
      return createApp();
    })().catch((error) => {
      appPromise = null;
      throw error;
    });
  }
  return appPromise;
}

export default async function handler(
  req: Request,
  res: Response
): Promise<void> {
  const app = await getApp();
  app(req, res);
}
