export function getHealth(_req, res) {
  res.json({
    status: 'ok',
    service: '@cinema/payment',
    timestamp: new Date().toISOString(),
  });
}
