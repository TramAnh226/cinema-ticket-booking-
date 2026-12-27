import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createApp } from './app.js';
import { db } from './db/knex.js';
import { startBookingExpiryJob } from './jobs/bookingExpiry.job.js';

const app = createApp();
const expiryJob = startBookingExpiryJob();
const host = process.env.HOST || '0.0.0.0';

const server = app.listen(env.API_PORT, host, () => {
  logger.info({ host, port: env.API_PORT }, '@cinema/api listening');
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, '@cinema/api shutting down');
  expiryJob.stop();

  const forceExitTimer = setTimeout(() => {
    logger.warn('@cinema/api forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close(async () => {
    try {
      await db.destroy();
    } catch (err) {
      logger.error({ err: err?.message }, 'Error closing database pool');
    } finally {
      clearTimeout(forceExitTimer);
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
