import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { initAuth } from './lib/auth.js';

async function bootstrap() {
  await connectDatabase();
  console.log('[DB] Connected to MongoDB');

  initAuth();
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[Server] Listening on http://localhost:${env.PORT}`);
  });

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(
        `[Server] Port ${env.PORT} is already in use by another process (e.g., macOS AirPlay Receiver uses port 5000). Set PORT=5001 in server/.env or free the port.`
      );
    } else {
      console.error('[Server] Listen error:', error);
    }
    process.exit(1);
  });

  const shutdown = async (signal: string) => {
    console.log(`[Server] Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

bootstrap().catch((error) => {
  console.error('[Server] Failed to start:', error);
  process.exit(1);
});
