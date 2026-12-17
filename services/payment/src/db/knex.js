import knex from 'knex';
import knexConfig from './knexfile.js';

export const db = knex(knexConfig);

export async function checkDbHealth() {
  try {
    await db.raw('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
