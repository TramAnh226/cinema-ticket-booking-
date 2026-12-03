import { env } from './config/env.js';
import { createPaymentApp, logger } from './app.js';

const app = createPaymentApp();
app.listen(env.PAYMENT_PORT, () => {
  logger.info({ port: env.PAYMENT_PORT }, '@cinema/payment listening');
});
