import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FIGURES_DIR = path.join(ROOT_DIR, 'report', 'figures', 'tronghieu');
const DEFAULT_LOADTEST_JSON = path.join(ROOT_DIR, 'docs', 'loadtest-autocannon-results.json');

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildErdHtml() {
  const groups = [
    {
      title: '1. Auth, RBAC & Guest Session',
      color: '#1d4ed8',
      bg: '#eff6ff',
      tables: [
        {
          name: 'users',
          cols: ['PK id (uuid)', 'UQ email (255)', 'full_name, phone, password_hash', 'role (CHECK 4 roles), is_active', 'token_version, email_verified_at'],
        },
        {
          name: 'refresh_tokens',
          cols: ['PK id (uuid)', 'FK user_id -> users (CASCADE)', 'UQ token_hash, family_id', 'expires_at, revoked_at, replaced_by'],
        },
        {
          name: 'password_reset_tokens',
          cols: ['PK id (uuid)', 'FK user_id -> users (CASCADE)', 'UQ token_hash', 'expires_at, used_at'],
        },
        {
          name: 'cinema_staff_assignments',
          cols: ['PK id (uuid)', 'FK user_id -> users (CASCADE)', 'FK cinema_id -> cinemas (RESTRICT)', 'UQ (user_id, cinema_id)'],
        },
        {
          name: 'guest_sessions',
          cols: ['PK id (uuid)', 'UQ token_hash (SHA-256)', 'expires_at (TTL 30m)'],
        },
      ],
    },
    {
      title: '2. Movie Catalog & Search',
      color: '#047857',
      bg: '#ecfdf5',
      tables: [
        {
          name: 'movies',
          cols: ['PK id (uuid)', 'UQ slug, title, original_title', 'duration_minutes (>0), age_rating', 'status (coming_soon|now_showing|ended)', 'poster_url, poster_public_id, GIN pg_trgm'],
        },
        {
          name: 'genres',
          cols: ['PK id (uuid)', 'UQ slug, name (non-empty)'],
        },
        {
          name: 'movie_genres',
          cols: ['PK (movie_id, genre_id)', 'FK movie_id -> movies (CASCADE)', 'FK genre_id -> genres (RESTRICT)'],
        },
      ],
    },
    {
      title: '3. Master Data & Showtimes',
      color: '#7c3aed',
      bg: '#f5f3ff',
      tables: [
        {
          name: 'cinemas',
          cols: ['PK id (uuid)', 'UQ slug, name, address, city', 'phone, is_active'],
        },
        {
          name: 'screens',
          cols: ['PK id (uuid)', 'FK cinema_id -> cinemas (RESTRICT)', 'UQ (cinema_id, name), is_active'],
        },
        {
          name: 'seats',
          cols: ['PK id (uuid)', 'FK screen_id -> screens (CASCADE)', 'UQ (screen_id, row_label, col_number)', 'seat_type (normal|vip|couple), is_active'],
        },
        {
          name: 'pricing_rules',
          cols: ['PK id (uuid)', 'UQ (format, day_type)', 'base_price, format_surcharge (BIGINT)', 'vip_multiplier, couple_multiplier'],
        },
        {
          name: 'combos',
          cols: ['PK id (uuid)', 'UQ slug, name, description', 'price (BIGINT >= 0), is_active'],
        },
        {
          name: 'showtimes',
          cols: ['PK id (uuid)', 'FK movie_id -> movies, screen_id -> screens', 'format (2D|3D|IMAX), status', 'starts_at, ends_at (ends_at > starts_at)'],
        },
      ],
    },
    {
      title: '4. Seat Hold, Booking & Idempotency (V22)',
      color: '#be123c',
      bg: '#fff1f2',
      tables: [
        {
          name: 'seat_holds',
          cols: ['PK id (uuid), UQ (id, showtime_id)', 'FK showtime_id, user_id, booking_id', 'guest_token_hash (XOR owner CHECK)', 'status (active|released|consumed|expired)', 'Partial UQ: 1 active hold / owner'],
        },
        {
          name: 'seat_hold_items',
          cols: ['PK (hold_id, seat_id)', 'FK (hold_id, showtime_id) -> seat_holds', 'FK seat_id -> seats (RESTRICT)', 'UQ (showtime_id, seat_id)'],
        },
        {
          name: 'bookings',
          cols: ['PK id (uuid), UQ booking_code, UQ hold_id', 'FK user_id -> users, showtime_id -> showtimes', 'guest_name/email/phone, status (5 states)', 'seat_subtotal, combo_subtotal, total_amount', 'payment_session_id, expires_at, checked_in_at'],
        },
        {
          name: 'booking_seats',
          cols: ['PK id (uuid)', 'FK booking_id, showtime_id, seat_id', 'seat_price (BIGINT >= 0), active (bool)', 'Partial UQ (showtime_id, seat_id) WHERE active'],
        },
        {
          name: 'booking_combos',
          cols: ['PK id (uuid)', 'FK booking_id -> bookings, combo_id -> combos', 'UQ (booking_id, combo_id)', 'quantity (>0), unit_price (BIGINT >= 0)'],
        },
        {
          name: 'idempotency_keys & processed_webhook_events',
          cols: ['idempotency_keys: UQ (owner_key, operation, idempotency_key)', 'request_hash, lock_token, lock_expires_at, response_body', 'processed_webhook_events: PK event_id, processed_at'],
        },
      ],
    },
  ];

  const renderTableCard = (table, accent) => `
    <div class="tbl">
      <div class="tbl-head" style="background:${accent}">${escapeHtml(table.name)}</div>
      <div class="tbl-body">
        ${table.cols.map((col) => `<div class="col">${escapeHtml(col)}</div>`).join('')}
      </div>
    </div>
  `;

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1440px;
    background: #ffffff;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    color: #0f172a;
    padding: 24px 28px;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    border-bottom: 2px solid #cbd5e1;
    padding-bottom: 10px;
    margin-bottom: 18px;
  }
  .header h1 { font-size: 22px; font-weight: 700; color: #0f172a; }
  .header .sub { font-size: 13px; color: #475569; }
  .db-core {
    border: 2px solid #334155;
    border-radius: 12px;
    padding: 14px;
    background: #f8fafc;
    margin-bottom: 16px;
  }
  .db-title {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
  }
  .db-badge {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 700;
    color: #fff;
    background: #0f172a;
  }
  .db-meta { font-size: 12px; color: #475569; }
  .core-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }
  .group {
    border: 1.5px solid #cbd5e1;
    border-radius: 10px;
    padding: 10px;
  }
  .group-title {
    font-size: 13px;
    font-weight: 700;
    margin-bottom: 8px;
  }
  .tbl-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }
  .tbl {
    background: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    overflow: hidden;
  }
  .tbl-head {
    color: #fff;
    font-size: 11.5px;
    font-weight: 700;
    padding: 4px 7px;
    font-family: Consolas, "Courier New", monospace;
  }
  .tbl-body { padding: 5px 7px; }
  .col {
    font-size: 10.5px;
    line-height: 1.38;
    color: #1e293b;
    font-family: Consolas, "Courier New", monospace;
  }
  .s2s-bar {
    display: flex;
    justify-content: space-around;
    align-items: center;
    margin: 10px 0 14px;
    gap: 14px;
  }
  .s2s-pill {
    flex: 1;
    text-align: center;
    background: #fef3c7;
    border: 1.5px dashed #d97706;
    border-radius: 8px;
    padding: 7px 10px;
    font-size: 12px;
    font-weight: 600;
    color: #92400e;
  }
  .soa-row {
    display: grid;
    grid-template-columns: 1.55fr 1fr;
    gap: 14px;
  }
  .db-soa {
    border: 2px solid #475569;
    border-radius: 12px;
    padding: 12px;
    background: #f8fafc;
  }
  .soa-tables-3 {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .rel-strip {
    margin-top: 12px;
    padding: 8px 12px;
    background: #f1f5f9;
    border-radius: 8px;
    font-size: 11.5px;
    color: #334155;
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
  }
  .rel-strip span strong { color: #0f172a; }
</style>
</head>
<body>
  <div class="header">
    <h1>Sơ đồ ERD Tổng thể 3 Cơ sở dữ liệu — Hệ thống Đặt Vé Xem Phim (Database-per-Service)</h1>
    <div class="sub">PostgreSQL 17 · 25 bảng nghiệp vụ · 35 migrations · Không join chéo DB</div>
  </div>

  <div class="db-core">
    <div class="db-title">
      <span class="db-badge">DB 1: cinema_core (Core API — core_user)</span>
      <span class="db-meta">21 bảng · 27 migrations · Quản lý người dùng, phim, rạp, suất chiếu, giữ ghế V22, đặt vé &amp; idempotency</span>
    </div>
    <div class="core-grid">
      ${groups
        .map(
          (g) => `
        <div class="group" style="background:${g.bg};border-color:${g.color}55">
          <div class="group-title" style="color:${g.color}">${escapeHtml(g.title)}</div>
          <div class="tbl-grid">
            ${g.tables.map((t) => renderTableCard(t, g.color)).join('')}
          </div>
        </div>
      `,
        )
        .join('')}
    </div>
    <div class="rel-strip">
      <span><strong>Quan hệ chính:</strong> cinemas (1:N) screens (1:N) seats</span>
      <span>movies (N:M qua movie_genres) genres</span>
      <span>movies + screens (1:N) showtimes</span>
      <span>seat_holds (1:N) seat_hold_items &amp; (1:1) bookings</span>
      <span>bookings (1:N) booking_seats &amp; (1:N) booking_combos</span>
    </div>
  </div>

  <div class="s2s-bar">
    <div class="s2s-pill">Core API → Payment Service: REST + API Key + Idempotency-Key (booking_ref = bookings.id)</div>
    <div class="s2s-pill">Payment Service → Core API: Webhook HMAC-SHA256 + Timestamp ≤ 5m + eventId</div>
    <div class="s2s-pill">Core API → Notification Service: REST + JWT Ed25519 (EdDSA, exp 60s, scope mail:send)</div>
  </div>

  <div class="soa-row">
    <div class="db-soa">
      <div class="db-title">
        <span class="db-badge" style="background:#0f766e">DB 2: cinema_payment (payment_user)</span>
        <span class="db-meta">3 bảng · 5 migrations</span>
      </div>
      <div class="soa-tables-3">
        ${renderTableCard(
          {
            name: 'payment_transactions',
            cols: ['PK id (uuid)', 'UQ session_id (uuid)', 'booking_ref, booking_code', 'amount (>=0), currency (VND)', 'status (pending|paid|failed|expired)', 'expires_at, paid_at'],
          },
          '#0f766e',
        )}
        ${renderTableCard(
          {
            name: 'webhook_deliveries',
            cols: ['PK id (uuid)', 'FK transaction_id -> payment_transactions', 'UQ event_id (uuid)', 'event_type, signature, payload (jsonb)', 'delivery_status, attempts, next_attempt_at'],
          },
          '#0f766e',
        )}
        ${renderTableCard(
          {
            name: 'payment_idempotency_keys',
            cols: ['PK idempotency_key (128)', 'payload_hash (SHA-256)', 'status (processing|completed)', 'response_status, response_body', 'lock_expires_at, expires_at'],
          },
          '#0f766e',
        )}
      </div>
    </div>

    <div class="db-soa">
      <div class="db-title">
        <span class="db-badge" style="background:#b45309">DB 3: cinema_notification (notification_user)</span>
        <span class="db-meta">1 bảng · 3 migrations</span>
      </div>
      <div>
        ${renderTableCard(
          {
            name: 'email_logs',
            cols: [
              'PK id (uuid) · UQ idempotency_key (uuid)',
              'recipient (255), template_type (50), payload_hash (64)',
              'status CHECK (pending | sending | sent | failed | uncertain)',
              'lock_token, lock_expires_at, idempotency_expires_at',
              'request_id, error_message, sent_at, created_at, updated_at',
            ],
          },
          '#b45309',
        )}
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildCoverageHtml() {
  const overall = [
    { label: 'Statements (All files)', value: 62.79, target: 60 },
    { label: 'Lines (All files)', value: 65.6, target: 60 },
    { label: 'Branches (All files)', value: 61.53, target: 60 },
    { label: 'Functions (All files)', value: 54.09, target: null },
  ];

  const modules = [
    { label: 'src/models/seat.model.js', value: 100.0 },
    { label: 'src/services/payment.client.js', value: 100.0 },
    { label: 'src/middlewares/bookingAuth.js', value: 100.0 },
    { label: 'src/utils/webhookHmac.js', value: 100.0 },
    { label: 'src/models/showtime.model.js', value: 99.11 },
    { label: 'src/routes/api/* (12 files)', value: 95.36 },
    { label: 'src/middlewares/* (7 files)', value: 94.35 },
    { label: 'src/models/booking.model.js', value: 92.69 },
    { label: 'src/services/notification.client.js', value: 82.75 },
  ];

  const renderBar = (item, accent) => {
    const color = accent || (item.value >= 60 ? '#059669' : '#d97706');
    return `
      <div class="row">
        <div class="lbl">${escapeHtml(item.label)}</div>
        <div class="track">
          <div class="target-line"></div>
          <div class="fill" style="width:${Math.min(item.value, 100)}%;background:${color}"></div>
        </div>
        <div class="val">${item.value.toFixed(2)}%</div>
      </div>
    `;
  };

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1120px;
    background: #ffffff;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    color: #0f172a;
    padding: 24px 28px;
  }
  h1 { font-size: 20px; font-weight: 700; margin-bottom: 4px; }
  .sub { font-size: 13px; color: #475569; margin-bottom: 18px; }
  .grid { display: grid; grid-template-columns: 1fr 1.25fr; gap: 20px; }
  .card {
    border: 1.5px solid #cbd5e1;
    border-radius: 10px;
    padding: 16px;
    background: #f8fafc;
  }
  .card h2 { font-size: 14px; font-weight: 700; color: #1e293b; margin-bottom: 12px; }
  .row {
    display: grid;
    grid-template-columns: 205px 1fr 62px;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
  }
  .lbl { font-size: 12px; color: #1e293b; font-weight: 500; }
  .track {
    position: relative;
    height: 18px;
    background: #e2e8f0;
    border-radius: 4px;
    overflow: hidden;
  }
  .fill { height: 100%; border-radius: 4px; }
  .target-line {
    position: absolute;
    left: 60%;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #dc2626;
    z-index: 2;
  }
  .val { font-size: 12px; font-weight: 700; text-align: right; color: #0f172a; }
  .legend {
    margin-top: 12px;
    font-size: 12px;
    color: #475569;
    display: flex;
    gap: 18px;
    align-items: center;
  }
  .dot { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: middle; margin-right: 5px; }
</style>
</head>
<body>
  <h1>Độ bao phủ mã nguồn @cinema/api (Vitest V8 Coverage — 20 test files, 211 tests pass)</h1>
  <div class="sub">Đo trực tiếp bằng lệnh <code>npm run test:coverage</code> trên nhánh tích hợp <code>main</code> (commit b94d8e5) · Ngưỡng yêu cầu mục 3.2: ≥ 60%</div>
  <div class="grid">
    <div class="card">
      <h2>Tổng quan toàn bộ services/api</h2>
      ${overall.map((item) => renderBar(item)).join('')}
      <div class="legend">
        <span><span class="dot" style="background:#059669"></span>Đạt ngưỡng ≥ 60%</span>
        <span><span class="dot" style="background:#dc2626"></span>Mốc mục tiêu 60%</span>
      </div>
    </div>
    <div class="card">
      <h2>Statement Coverage các module trọng tâm</h2>
      ${modules.map((item) => renderBar(item, '#2563eb')).join('')}
    </div>
  </div>
</body>
</html>`;
}

function buildAutocannonHtml(report) {
  const endpoints = report.endpoints || [];
  const levels = report.connections || [];

  const maxLatency = Math.max(
    220,
    ...endpoints.flatMap((ep) =>
      ep.runs.flatMap((r) => [r.latency.p50, r.latency.p95 ?? r.latency.p97_5 ?? 0, r.latency.p99]),
    ),
  );
  const maxRps = Math.max(
    100,
    ...endpoints.flatMap((ep) => ep.runs.map((r) => r.requestsPerSec.average)),
  );

  const renderEndpointSection = (ep) => {
    const targetMs = ep.targetMs;
    const rows = ep.runs
      .map((r) => {
        const p95 = r.latency.p95 ?? r.latency.p97_5 ?? 0;
        const p50Pct = Math.min((r.latency.p50 / maxLatency) * 100, 100);
        const p95Pct = Math.min((p95 / maxLatency) * 100, 100);
        const p99Pct = Math.min((r.latency.p99 / maxLatency) * 100, 100);
        const rpsPct = Math.min((r.requestsPerSec.average / maxRps) * 100, 100);
        const targetPct = Math.min((targetMs / maxLatency) * 100, 100);
        return `
          <div class="run-block">
            <div class="run-title">c = ${r.connections} · ${r.duration}s · ${r.totalRequests.toLocaleString('vi-VN')} req · lỗi/non-2xx: ${r.errors + r.non2xx}</div>
            <div class="metric-row">
              <span>p50</span>
              <div class="track"><div class="tline" style="left:${targetPct}%"></div><div class="bar" style="width:${p50Pct}%;background:#2563eb"></div></div>
              <strong>${r.latency.p50.toFixed(1)} ms</strong>
            </div>
            <div class="metric-row">
              <span>p95/97.5</span>
              <div class="track"><div class="tline" style="left:${targetPct}%"></div><div class="bar" style="width:${p95Pct}%;background:#7c3aed"></div></div>
              <strong>${p95.toFixed(1)} ms</strong>
            </div>
            <div class="metric-row">
              <span>p99</span>
              <div class="track"><div class="tline" style="left:${targetPct}%"></div><div class="bar" style="width:${p99Pct}%;background:#db2777"></div></div>
              <strong>${r.latency.p99.toFixed(1)} ms</strong>
            </div>
            <div class="metric-row">
              <span>Throughput</span>
              <div class="track"><div class="bar" style="width:${rpsPct}%;background:#059669"></div></div>
              <strong>${r.requestsPerSec.average.toFixed(1)} req/s</strong>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="card">
        <h2>${escapeHtml(ep.label)}</h2>
        <div class="ep-url"><code>${escapeHtml(ep.path)}</code> · Mục tiêu: &lt; ${targetMs} ms</div>
        ${rows}
      </div>
    `;
  };

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1180px;
    background: #ffffff;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    color: #0f172a;
    padding: 24px 28px;
  }
  h1 { font-size: 20px; font-weight: 700; margin-bottom: 4px; }
  .sub { font-size: 13px; color: #475569; margin-bottom: 16px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; }
  .card {
    border: 1.5px solid #cbd5e1;
    border-radius: 10px;
    padding: 16px;
    background: #f8fafc;
  }
  .card h2 { font-size: 15px; font-weight: 700; margin-bottom: 4px; }
  .ep-url { font-size: 12px; color: #475569; margin-bottom: 12px; }
  .run-block {
    background: #fff;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 10px 12px;
    margin-bottom: 10px;
  }
  .run-title { font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 7px; }
  .metric-row {
    display: grid;
    grid-template-columns: 74px 1fr 84px;
    gap: 8px;
    align-items: center;
    margin-bottom: 5px;
    font-size: 11.5px;
  }
  .metric-row strong { text-align: right; }
  .track {
    position: relative;
    height: 14px;
    background: #e2e8f0;
    border-radius: 4px;
    overflow: hidden;
  }
  .bar { height: 100%; border-radius: 4px; }
  .tline {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #dc2626;
    z-index: 2;
  }
</style>
</head>
<body>
  <h1>Kết quả Load Test autocannon — Core API (Docker Compose Local)</h1>
  <div class="sub">Mức đồng thời: ${escapeHtml(levels.join(', '))} connections · Thời lượng: ${escapeHtml(report.durationSeconds)}s/mức · Ngày đo: ${escapeHtml(report.measuredAt)} · Vạch đỏ: ngưỡng mục tiêu</div>
  <div class="grid">
    ${endpoints.map(renderEndpointSection).join('')}
  </div>
</body>
</html>`;
}

async function launchBrowser() {
  const candidates = [
    { headless: true },
    { headless: true, channel: 'chrome' },
    { headless: true, channel: 'msedge' },
  ];
  let lastError;
  for (const options of candidates) {
    try {
      return await chromium.launch(options);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function renderHtmlToPng(html, outputPath, width) {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({
      viewport: { width, height: 100 },
      deviceScaleFactor: 2,
    });
    await page.setContent(html, { waitUntil: 'load' });
    await page.screenshot({ path: outputPath, fullPage: true });
  } finally {
    await browser.close();
  }
}

export async function renderAutocannonChart(
  reportData,
  outputPath = path.join(FIGURES_DIR, 'autocannon-results.png'),
) {
  const html = buildAutocannonHtml(reportData);
  await renderHtmlToPng(html, outputPath, 1180);
  return outputPath;
}

export async function generateStaticReportFigures() {
  const erdPath = path.join(FIGURES_DIR, 'erd-3-databases.png');
  const coveragePath = path.join(FIGURES_DIR, 'api-coverage-summary.png');

  await renderHtmlToPng(buildErdHtml(), erdPath, 1440);
  await renderHtmlToPng(buildCoverageHtml(), coveragePath, 1120);

  const generated = [erdPath, coveragePath];

  try {
    const raw = await fs.readFile(DEFAULT_LOADTEST_JSON, 'utf8');
    const reportData = JSON.parse(raw);
    const autocannonPath = await renderAutocannonChart(reportData);
    generated.push(autocannonPath);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  return generated;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const files = await generateStaticReportFigures();
  process.stdout.write(`Generated ${files.length} figure(s):\n${files.map((f) => `- ${f}`).join('\n')}\n`);
}
