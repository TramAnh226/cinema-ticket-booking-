import { env } from './config/env.js';
import { createPaymentApp, logger } from './app.js';
import { db } from './db/knex.js';
import { WEBHOOK_RETRY_INTERVAL_MS } from './services/payment.service.js';

const app = createPaymentApp();
const paymentService = app.locals.paymentService;
const host = process.env.HOST || '0.0.0.0';

const retryPendingWebhooks = () => {
  paymentService.retryPendingWebhooks().catch((err) => {
    logger.error({ err: err?.message }, 'Không thể xử lý hàng đợi webhook thanh toán');
  });
};

retryPendingWebhooks();
const retryTimer = setInterval(retryPendingWebhooks, WEBHOOK_RETRY_INTERVAL_MS);
retryTimer.unref();

const server = app.listen(env.PAYMENT_PORT, host, () => {
  logger.info({ host, port: env.PAYMENT_PORT }, '@cinema/payment listening');
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, '@cinema/payment shutting down');
  clearInterval(retryTimer);

  const forceExitTimer = setTimeout(() => {
    logger.warn('@cinema/payment forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close(async () => {
    try {
      await db.destroy();
    } catch (err) {
      logger.error({ err: err?.message }, 'Error closing payment database pool');
    } finally {
      clearTimeout(forceExitTimer);
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
