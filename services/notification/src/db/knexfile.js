import { env } from '../config/env.js';

export default {
  client: 'pg',
  connection: env.NOTIFICATION_DATABASE_URL,
  pool: {
    min: 1,
    max: 5,
    afterCreate(conn, done) {
      conn.query('SET statement_timeout = 5000;', (err) => done(err, conn));
    },
  },
  migrations: { directory: './migrations', tableName: 'knex_migrations' },
};
