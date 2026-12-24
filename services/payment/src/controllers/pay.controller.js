import { formatDateTimeVN, formatVND } from '@cinema/shared';
import { z } from 'zod';
import { buildSafeReturnUrl } from '../services/payment.service.js';

const uuidSchema = z.string().uuid();

const STATUS_LABELS = {
  pending: 'Đang chờ thanh toán',
  paid: 'Thanh toán thành công',
  failed: 'Thanh toán thất bại',
  expired: 'Phiên đã hết hạn',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderNotFoundPage() {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Không tìm thấy phiên thanh toán | CineVN Pay</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 2rem; }
    .card { max-width: 480px; margin: 3rem auto; padding: 2rem; border-radius: 12px; background: #1e293b; border: 1px solid #334155; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Không tìm thấy phiên thanh toán</h1>
    <p>Liên kết thanh toán không hợp lệ hoặc phiên giao dịch không tồn tại.</p>
  </main>
</body>
</html>`;
}

function renderCheckoutPage(tx, safeReturnUrl) {
  const safeSessionId = escapeHtml(tx.session_id);
  const safeBookingRef = escapeHtml(tx.booking_code || tx.booking_ref);
  const safeDescription = escapeHtml(tx.description || 'Thanh toán vé xem phim CineVN');
  const safeAmount = escapeHtml(formatVND(tx.amount));
  const safeExpiresAt = escapeHtml(formatDateTimeVN(tx.expires_at));
  const safeStatus = escapeHtml(STATUS_LABELS[tx.status] ?? tx.status);
  const safeBackHref = escapeHtml(safeReturnUrl);

  const actionSection =
    tx.status === 'pending'
      ? `<form method="POST" action="/pay/${safeSessionId}/simulate" class="actions">
          <button type="submit" name="outcome" value="paid" class="btn btn-paid">Thanh toán thành công</button>
          <button type="submit" name="outcome" value="failed" class="btn btn-failed">Thanh toán thất bại</button>
          <button type="submit" name="outcome" value="expired" class="btn btn-expired">Phiên hết hạn</button>
        </form>`
      : `<div class="done">
          <p>Giao dịch này đã kết thúc với trạng thái: <strong>${safeStatus}</strong>.</p>
          <a href="${safeBackHref}" class="btn btn-back">Quay lại trang đặt vé</a>
        </div>`;

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Cổng thanh toán giả lập | CineVN Pay</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 1.5rem; }
    .card { max-width: 520px; margin: 2rem auto; padding: 2rem; border-radius: 14px; background: #1e293b; border: 1px solid #334155; }
    .badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 999px; background: #334155; font-size: 0.875rem; }
    .meta { margin: 1.25rem 0; padding: 1rem; border-radius: 10px; background: #0f172a; border: 1px solid #334155; }
    .row { display: flex; justify-content: space-between; gap: 1rem; margin: 0.5rem 0; }
    .label { color: #94a3b8; }
    .amount { font-size: 1.25rem; font-weight: 700; color: #38bdf8; }
    .actions { display: grid; gap: 0.75rem; margin-top: 1.5rem; }
    .btn { display: block; width: 100%; padding: 0.85rem 1rem; border: 0; border-radius: 8px; font-size: 1rem; font-weight: 600; cursor: pointer; text-align: center; text-decoration: none; box-sizing: border-box; }
    .btn-paid { background: #16a34a; color: #fff; }
    .btn-failed { background: #dc2626; color: #fff; }
    .btn-expired { background: #d97706; color: #fff; }
    .btn-back { background: #2563eb; color: #fff; margin-top: 1rem; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">CineVN Pay (Giả lập)</span>
    <h1>Xác nhận thanh toán</h1>
    <div class="meta">
      <div class="row"><span class="label">Mã đặt chỗ</span><strong>${safeBookingRef}</strong></div>
      <div class="row"><span class="label">Nội dung</span><span>${safeDescription}</span></div>
      <div class="row"><span class="label">Số tiền</span><span class="amount">${safeAmount}</span></div>
      <div class="row"><span class="label">Hạn thanh toán</span><span>${safeExpiresAt}</span></div>
      <div class="row"><span class="label">Trạng thái</span><strong>${safeStatus}</strong></div>
    </div>
    ${actionSection}
  </main>
</body>
</html>`;
}

export function createPayController(paymentService) {
  return {
    async showCheckoutPage(req, res, next) {
      try {
        if (!uuidSchema.safeParse(req.params.sessionId).success) {
          res.status(404).type('html').send(renderNotFoundPage());
          return;
        }

        const requestId =
          typeof req.id === 'string' ? req.id : req.headers['x-request-id'] || undefined;
        const tx = await paymentService.getSessionForDisplay(req.params.sessionId, { requestId });
        if (!tx) {
          res.status(404).type('html').send(renderNotFoundPage());
          return;
        }

        const safeReturnUrl = buildSafeReturnUrl(tx);
        res.status(200).type('html').send(renderCheckoutPage(tx, safeReturnUrl));
      } catch (err) {
        next(err);
      }
    },

    async simulatePayment(req, res, next) {
      try {
        if (!uuidSchema.safeParse(req.params.sessionId).success) {
          res.status(404).type('html').send(renderNotFoundPage());
          return;
        }

        const requestId =
          typeof req.id === 'string' ? req.id : req.headers['x-request-id'] || undefined;

        const { safeReturnUrl } = await paymentService.simulateOutcome(
          req.params.sessionId,
          req.body?.outcome,
          { requestId },
        );

        res.redirect(302, safeReturnUrl);
      } catch (err) {
        if (err.status === 404) {
          res.status(404).type('html').send(renderNotFoundPage());
          return;
        }
        next(err);
      }
    },
  };
}
