import { checkDbHealth } from '../db/knex.js';

/**
 * Kiểm tra khả năng kết nối tới PostgreSQL của dịch vụ Core API.
 */
export async function isDatabaseHealthy() {
  return checkDbHealth();
}
