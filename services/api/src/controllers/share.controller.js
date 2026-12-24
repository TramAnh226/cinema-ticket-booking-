import { env } from '../config/env.js';
import { getCloudinaryCloudName, isAllowedPosterUrl } from '../utils/posterUrl.js';

const LOCAL_POSTER_RE = /^\/images\/movies\/[a-z0-9-]+\.(?:svg|webp|jpg|jpeg|png)$/;
const DEFAULT_CLIENT_ORIGIN = 'http://localhost:5173';

function getClientOrigin(clientOrigin = env.CLIENT_ORIGIN) {
  return clientOrigin.split(',')[0].trim() || DEFAULT_CLIENT_ORIGIN;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function resolveSharePosterUrl(
  posterUrl,
  { clientOrigin = env.CLIENT_ORIGIN, cloudinaryCloudName = getCloudinaryCloudName() } = {},
) {
  if (typeof posterUrl !== 'string' || !posterUrl.trim()) return null;
  const raw = posterUrl.trim();
  if (LOCAL_POSTER_RE.test(raw) && isAllowedPosterUrl(raw, cloudinaryCloudName)) {
    try {
      return new URL(raw, getClientOrigin(clientOrigin)).toString();
    } catch {
      return null;
    }
  }
  if (!cloudinaryCloudName || !isAllowedPosterUrl(raw, cloudinaryCloudName)) return null;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'res.cloudinary.com' &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname.startsWith(`/${cloudinaryCloudName}/image/upload/`)
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function formatShowtime(startsAt) {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(startsAt));
}

function renderNotFoundPage() {
  return '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Không tìm thấy phim</title><h1>Không tìm thấy phim</h1></html>';
}

export function createShareController({
  catalogModel,
  showtimeModel,
  clientOrigin = env.CLIENT_ORIGIN,
  publicApiUrl = env.PUBLIC_API_URL,
  cloudinaryCloudName = getCloudinaryCloudName(),
}) {
  return {
    async showMovieShare(req, res) {
      const movie = await catalogModel.findMovieBySlug(req.params.slug);
      if (!movie) {
        res.status(404).type('html').send(renderNotFoundPage());
        return;
      }

      const showtimes = await showtimeModel.listShareShowtimes(movie.id);
      const title = `Đặt vé xem phim: ${movie.title} | Cinema Ticket Booking`;
      const description = movie.description || 'Xem lịch chiếu và đặt vé trực tuyến tại CineVN.';
      const baseOrigin = getClientOrigin(clientOrigin);
      const spaUrl = new URL(`/movies/${encodeURIComponent(movie.slug)}`, baseOrigin).toString();
      const canonicalUrl = new URL(
        `/share/movies/${encodeURIComponent(movie.slug)}`,
        publicApiUrl,
      ).toString();
      const posterUrl = resolveSharePosterUrl(movie.posterUrl, {
        clientOrigin: baseOrigin,
        cloudinaryCloudName,
      });
      const schedules = showtimes.length
        ? `<ul>${showtimes
            .map(
              (showtime) => `<li><strong>${escapeHtml(formatShowtime(showtime.startsAt))}</strong> — ${escapeHtml(showtime.format)} · ${escapeHtml(showtime.cinemaName)} · ${escapeHtml(showtime.screenName)}</li>`,
            )
            .join('')}</ul>`
        : '<p>Hiện chưa có suất chiếu mở bán.</p>';

      res.type('html').send(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  ${posterUrl ? `<meta property="og:image" content="${escapeHtml(posterUrl)}" />` : ''}
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <style>body{font-family:system-ui,sans-serif;margin:0;padding:2rem;background:#0f172a;color:#f8fafc}.card{max-width:760px;margin:2rem auto;padding:2rem;border-radius:12px;background:#1e293b;border:1px solid #334155}.poster{display:block;width:240px;height:340px;object-fit:cover;border-radius:8px}li{padding:.4rem 0}.btn{display:inline-block;margin-top:1rem;padding:.75rem 1.25rem;border-radius:8px;background:#e11d48;color:#fff;text-decoration:none;font-weight:600}</style>
</head>
<body>
  <main class="card">
    ${posterUrl ? `<img class="poster" src="${escapeHtml(posterUrl)}" alt="Poster ${escapeHtml(movie.title)}" width="240" height="340" loading="lazy" />` : ''}
    <h1>${escapeHtml(movie.title)}</h1>
    <p>${escapeHtml(description)}</p>
    <p>Đạo diễn: ${escapeHtml(movie.director || 'Đang cập nhật')} · Thời lượng: ${escapeHtml(movie.durationMinutes)} phút · Phân loại: ${escapeHtml(movie.ageRating || 'Đang cập nhật')}</p>
    <h2>Lịch chiếu sắp tới</h2>
    ${schedules}
    <a class="btn" href="${escapeHtml(spaUrl)}">Chọn suất và đặt vé</a>
  </main>
</body>
</html>`);
    },
  };
}
