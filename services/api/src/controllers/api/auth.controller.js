export function refresh(_req, res) {
  res.status(501).json({
    error: { code: 'NOT_IMPLEMENTED', message: 'Endpoint sẽ được triển khai ở Giai đoạn 1' },
  });
}
