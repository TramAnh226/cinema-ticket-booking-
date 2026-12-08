export function sendNotification(req, res) {
  res.status(202).json({
    accepted: true,
    message: 'Khung dịch vụ thông báo đã sẵn sàng (triển khai đầy đủ ở Tuần 2-3)',
    caller: req.serviceCaller,
    to: req.body?.to ?? null,
  });
}
