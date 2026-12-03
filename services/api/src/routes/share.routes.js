import { Router } from 'express';
import { env } from '../config/env.js';

const router = Router();

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Trang SSR duy nhất dùng cho mục đích chia sẻ (theo mục 1, 2.3 & 4.1 đặc tả).
 * Trả HTML server-rendered có escape XSS và OpenGraph metadata để so sánh CSR vs SSR.
 */
router.get('/movies/:slug', (req, res) => {
  const safeSlug = escapeHtml(req.params.slug);
  const title = `Đặt vé xem phim: ${safeSlug} | Cinema Ticket Booking`;
  const spaUrl = `${env.CLIENT_ORIGIN}/movies/${encodeURIComponent(req.params.slug)}`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="Xem lịch chiếu và đặt vé trực tuyến nhanh chóng tại chuỗi rạp Việt Nam." />
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 2rem; background: #0f172a; color: #f8fafc; }
    .card { max-width: 640px; margin: 2rem auto; padding: 2rem; border-radius: 12px; background: #1e293b; border: 1px solid #334155; }
    .btn { display: inline-block; margin-top: 1rem; padding: 0.75rem 1.25rem; border-radius: 8px; background: #e11d48; color: #fff; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <main class="card">
    <p>Trang chia sẻ SSR (Server-Side Rendered)</p>
    <h1>${safeSlug}</h1>
    <p>Trang này được render trực tiếp từ máy chủ Express để tối ưu OpenGraph và thời gian hiển thị đầu tiên (FCP).</p>
    <a class="btn" href="${escapeHtml(spaUrl)}">Mở trang đặt vé tương tác (SPA)</a>
  </main>
</body>
</html>`);
});

export default router;
