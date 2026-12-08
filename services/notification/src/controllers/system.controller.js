export function getHealth(_req, res) {
  res.json({
    status: 'ok',
    service: '@cinema/notification',
    timestamp: new Date().toISOString(),
  });
}
