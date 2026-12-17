import { env } from './config/env.js';
import { createPaymentApp, logger } from './app.js';
import { WEBHOOK_RETRY_INTERVAL_MS } from './services/payment.service.js';

const app = createPaymentApp();
const paymentService = app.locals.paymentService;
const retryPendingWebhooks = () => {
  paymentService.retryPendingWebhooks().catch((err) => {
    logger.error({ err: err?.message }, 'Không thể xử lý hàng đợi webhook thanh toán');
  });
};

retryPendingWebhooks();
const retryTimer = setInterval(retryPendingWebhooks, WEBHOOK_RETRY_INTERVAL_MS);
retryTimer.unref();

app.listen(env.PAYMENT_PORT, () => {
  logger.info({ port: env.PAYMENT_PORT }, '@cinema/payment listening');
});
