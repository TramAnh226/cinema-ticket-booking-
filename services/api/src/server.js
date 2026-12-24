import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createApp } from './app.js';
import { startBookingExpiryJob } from './jobs/bookingExpiry.job.js';

const app = createApp();
const expiryJob = startBookingExpiryJob();

const server = app.listen(env.API_PORT, () => {
  logger.info({ port: env.API_PORT }, '@cinema/api listening');
});

function shutdown() {
  expiryJob.stop();
  server.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
