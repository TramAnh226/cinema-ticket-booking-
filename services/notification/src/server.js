import { env } from './config/env.js';
import { createNotificationApp, logger } from './app.js';
import { db } from './db/knex.js';

const app = createNotificationApp();
const host = process.env.HOST || '0.0.0.0';

const server = app.listen(env.NOTIFICATION_PORT, host, () => {
  logger.info({ host, port: env.NOTIFICATION_PORT }, '@cinema/notification listening');
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, '@cinema/notification shutting down');

  const forceExitTimer = setTimeout(() => {
    logger.warn('@cinema/notification forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close(async () => {
    try {
      await db.destroy();
    } catch (err) {
      logger.error({ err: err?.message }, 'Error closing notification database pool');
    } finally {
      clearTimeout(forceExitTimer);
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
