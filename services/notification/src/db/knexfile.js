import { env } from '../config/env.js';

export default {
  client: 'pg',
  connection: env.NOTIFICATION_DATABASE_URL,
  pool: { min: 1, max: 5 },
  migrations: { directory: './migrations', tableName: 'knex_migrations' },
};
