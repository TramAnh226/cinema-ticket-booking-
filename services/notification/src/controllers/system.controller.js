import { checkDbHealth } from '../db/knex.js';

export async function getHealth(req, res) {
  const payload = {
    status: 'ok',
    service: '@cinema/notification',
    timestamp: new Date().toISOString(),
  };

  if (req.query.db === 'true') {
    const dbOk = await checkDbHealth();
    payload.db = dbOk ? 'ok' : 'error';
    if (!dbOk) {
      res.status(503).json({ ...payload, status: 'degraded' });
      return;
    }
  }

  res.json(payload);
}
