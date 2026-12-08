import crypto from 'node:crypto';

export function createSession(req, res) {
  res.status(201).json({
    message: 'Khung dịch vụ thanh toán giả lập đã sẵn sàng (triển khai đầy đủ ở Tuần 2-3)',
    sessionId: crypto.randomUUID(),
    bookingRef: req.body?.bookingRef ?? null,
  });
}
