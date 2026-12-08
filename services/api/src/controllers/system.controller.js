import * as SystemModel from '../models/system.model.js';

export async function getHealth(req, res) {
  const checkDb = req.query.db === 'true';
  const dbHealthy = checkDb ? await SystemModel.isDatabaseHealthy() : null;
  const status = checkDb && !dbHealthy ? 'degraded' : 'ok';

  res.status(status === 'ok' ? 200 : 503).json({
    status,
    service: '@cinema/api',
    ...(checkDb ? { database: dbHealthy ? 'up' : 'down' } : {}),
    timestamp: new Date().toISOString(),
  });
}

export function ping(_req, res) {
  res.json({ ok: true, version: 'v1' });
}

export function createOpenApiHandler(openApiDoc) {
  return (_req, res) => {
    res.json(openApiDoc);
  };
}
