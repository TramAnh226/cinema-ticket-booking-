import { env } from './config/env.js';
import { createNotificationApp, logger } from './app.js';

const app = createNotificationApp();
app.listen(env.NOTIFICATION_PORT, () => {
  logger.info({ port: env.NOTIFICATION_PORT }, '@cinema/notification listening');
});
