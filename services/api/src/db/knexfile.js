import { env } from '../config/env.js';

function buildPgConnection(connectionString, rawEnv = process.env) {
  let parsedUrl;
  try {
    parsedUrl = new URL(connectionString);
  } catch {
    return connectionString;
  }

  const sslMode = parsedUrl.searchParams.get('sslmode')?.toLowerCase() || '';
  if (sslMode === 'disable') {
    return connectionString;
  }

  const forceSsl = rawEnv.DB_SSL === 'true';
  const requiresSsl = ['require', 'verify-ca', 'verify-full'].includes(sslMode);
  if (!forceSsl && !requiresSsl) {
    return connectionString;
  }

  const rejectUnauthorized =
    rawEnv.DB_SSL_REJECT_UNAUTHORIZED !== undefined
      ? rawEnv.DB_SSL_REJECT_UNAUTHORIZED !== 'false'
      : sslMode === 'verify-ca' || sslMode === 'verify-full';

  parsedUrl.searchParams.delete('sslmode');
  return {
    connectionString: parsedUrl.toString(),
    ssl: { rejectUnauthorized },
  };
}

export default {
  client: 'pg',
  connection: buildPgConnection(env.CORE_DATABASE_URL),
  pool: {
    min: 2,
    max: 10,
    afterCreate(conn, done) {
      conn.query('SET statement_timeout = 5000;', (err) => done(err, conn));
    },
  },
  migrations: {
    directory: './migrations',
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: './seeds',
  },
};
