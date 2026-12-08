import { loadEnv } from './config/env.js';
import { closePool, getPool } from './config/db.js';
import { assertPrivateBucket } from './config/supabase.js';
import { createApp } from './app.js';

async function startServer() {
  const env = loadEnv();
  const pool = getPool();

  // Verify PostgreSQL connectivity at startup
  await pool.query('SELECT 1');

  // Fail closed if the configured Supabase bucket is public or unreachable
  await assertPrivateBucket();

  const app = createApp({ pool, env });

  const server = app.listen(env.PORT, () => {
    console.log(`TrustVault API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal) => {
    console.log(`Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start TrustVault server:', err.message);
  process.exit(1);
});
