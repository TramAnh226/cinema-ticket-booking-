import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAutocannonChart } from './generate-tronghieu-figures.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const apiOrigin = (process.env.API_ORIGIN || 'http://127.0.0.1:4000').replace(/\/$/, '');
const durationSeconds = Number(process.env.LOADTEST_DURATION || 15);
const warmupSeconds = Number(process.env.LOADTEST_WARMUP_SECONDS || 3);
const connections = (process.env.LOADTEST_CONNECTIONS || '10,25,50')
  .split(',')
  .map((item) => Number(item.trim()))
  .filter((n) => Number.isInteger(n) && n > 0);
const outputJsonPath = path.resolve(
  ROOT_DIR,
  process.env.LOADTEST_OUTPUT_JSON || 'docs/loadtest-autocannon-results.json',
);
const outputMdPath = path.resolve(
  ROOT_DIR,
  process.env.LOADTEST_OUTPUT_MD || 'docs/LOADTEST-AUTOCANNON.md',
);
const shouldRenderCharts = process.env.LOADTEST_RENDER_CHARTS !== 'false';

if (!Number.isInteger(durationSeconds) || durationSeconds < 3) {
  throw new Error('LOADTEST_DURATION must be an integer >= 3.');
}
if (connections.length === 0) {
  throw new Error('LOADTEST_CONNECTIONS must contain at least one positive integer (e.g. 10,25,50).');
}

function formatDateOffsetVN(offsetDays = 0) {
  const target = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: 'application/json' } });
  const body = await response.json().catch(() => null);
  return { status: response.status, ok: response.ok, body };
}

async function resolveTargets() {
  const health = await fetchJson(`${apiOrigin}/health`).catch(() => null);
  if (!health?.ok) {
    throw new Error(
      `Core API is not reachable at ${apiOrigin}/health. Start Docker Compose first with:\n` +
        '  GLOBAL_RATE_LIMIT_MAX=100000 SEAT_POLLING_RATE_LIMIT_MAX=100000 docker compose up -d',
    );
  }

  let date = process.env.LOADTEST_DATE || '';
  let showtimeId = process.env.LOADTEST_SHOWTIME_ID || '';

  if (!date || !showtimeId) {
    for (let offset = 0; offset <= 14; offset += 1) {
      const candidateDate = date || formatDateOffsetVN(offset);
      const res = await fetchJson(
        `${apiOrigin}/api/v1/showtimes?date=${encodeURIComponent(candidateDate)}&pageSize=50`,
      );
      const items = Array.isArray(res.body?.data) ? res.body.data : [];
      const onSale = items.find((item) => item?.id && item.status === 'on_sale') || items[0];
      if (onSale?.id) {
        date = candidateDate;
        showtimeId = showtimeId || onSale.id;
        break;
      }
      if (date) break;
    }
  }

  if (!date || !showtimeId) {
    throw new Error(
      'Could not discover an active showtime automatically. Pass LOADTEST_DATE and LOADTEST_SHOWTIME_ID explicitly.',
    );
  }

  const seatCheck = await fetchJson(`${apiOrigin}/api/v1/showtimes/${encodeURIComponent(showtimeId)}/seats`);
  if (!seatCheck.ok) {
    throw new Error(`Seat status probe failed for showtime ${showtimeId} (HTTP ${seatCheck.status}).`);
  }

  const seatCount = Array.isArray(seatCheck.body?.data?.seats)
    ? seatCheck.body.data.seats.length
    : Array.isArray(seatCheck.body?.data)
      ? seatCheck.body.data.length
      : null;

  return { date, showtimeId, seatCount };
}

function runAutocannon({ url, conn, duration }) {
  const safeUrl = process.platform === 'win32' ? `"${url}"` : url;
  const args = ['--yes', 'autocannon', '-c', String(conn), '-d', String(duration), '-j', safeUrl];
  const proc = spawnSync('npx', args, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 20 * 1024 * 1024,
  });

  if (proc.error) {
    throw proc.error;
  }
  if (proc.status !== 0) {
    throw new Error(`autocannon exited with code ${proc.status}: ${proc.stderr || proc.stdout}`);
  }

  const jsonStart = proc.stdout.indexOf('{');
  if (jsonStart === -1) {
    throw new Error(`Unexpected autocannon output (no JSON found): ${proc.stdout}`);
  }
  return JSON.parse(proc.stdout.slice(jsonStart));
}

function summarizeRun(raw, conn, duration) {
  const status429 = Number(raw.statusCodeStats?.['429']?.count ?? 0);
  return {
    connections: conn,
    duration,
    totalRequests: Number(raw.requests?.total ?? 0),
    requestsPerSec: {
      average: Number(raw.requests?.average ?? 0),
      mean: Number(raw.requests?.mean ?? 0),
      p50: Number(raw.requests?.p50 ?? 0),
      p99: Number(raw.requests?.p99 ?? 0),
    },
    latency: {
      average: Number(raw.latency?.average ?? 0),
      p50: Number(raw.latency?.p50 ?? 0),
      p95: raw.latency?.p95 != null ? Number(raw.latency.p95) : null,
      p97_5: Number(raw.latency?.p97_5 ?? 0),
      p99: Number(raw.latency?.p99 ?? 0),
      max: Number(raw.latency?.max ?? 0),
    },
    throughputBytesPerSec: Number(raw.throughput?.average ?? 0),
    errors: Number(raw.errors ?? 0),
    timeouts: Number(raw.timeouts ?? 0),
    non2xx: Number(raw.non2xx ?? 0),
    status429,
  };
}

function buildMarkdownReport(report) {
  const lines = [
    '# Báo cáo Load Test `autocannon` — API Lịch chiếu & Trạng thái ghế',
    '',
    `- **Thời điểm đo:** ${report.measuredAt}`,
    `- **Môi trường:** ${report.environment.platform} (${report.environment.arch}) · Node.js ${report.environment.nodeVersion} · CPU ${report.environment.cpuCount} luồng`,
    `- **API Origin:** \`${report.apiOrigin}\``,
    `- **Dữ liệu đo:** ngày \`${report.targets.date}\`, suất chiếu \`${report.targets.showtimeId}\`${report.targets.seatCount ? ` (${report.targets.seatCount} ghế)` : ''}`,
    `- **Cấu hình:** warm-up ${report.warmupSeconds}s, đo ${report.durationSeconds}s/mức với các mức đồng thời \`${report.connections.join(', ')}\` connections.`,
    '',
    '## Lệnh tái lập trên Docker Compose local',
    '',
    '```powershell',
    '$env:GLOBAL_RATE_LIMIT_MAX = "100000"',
    '$env:SEAT_POLLING_RATE_LIMIT_MAX = "100000"',
    'docker compose up -d',
    'npm run loadtest:autocannon',
    '```',
    '',
    '## Kết quả đo chi tiết',
    '',
  ];

  for (const ep of report.endpoints) {
    lines.push(`### ${ep.label} (\`${ep.path}\` — mục tiêu < ${ep.targetMs} ms)`);
    lines.push('');
    lines.push('| Connections | Tổng req | Req/s (avg) | Latency avg (ms) | p50 (ms) | p97.5 (ms) | p99 (ms) | Lỗi / 429 | Đạt mục tiêu (p97.5) |');
    lines.push('| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |');
    for (const r of ep.runs) {
      const passed = r.errors === 0 && r.non2xx === 0 && r.latency.p97_5 < ep.targetMs;
      lines.push(
        `| ${r.connections} | ${r.totalRequests.toLocaleString('en-US')} | ${r.requestsPerSec.average.toFixed(1)} | ${r.latency.average.toFixed(1)} | ${r.latency.p50.toFixed(1)} | ${r.latency.p97_5.toFixed(1)} | ${r.latency.p99.toFixed(1)} | ${r.errors + r.non2xx} (${r.status429}) | ${passed ? 'Đạt' : 'Cần kiểm tra'} |`,
      );
    }
    lines.push('');
  }

  lines.push('## Biểu đồ xuất cho báo cáo LaTeX');
  lines.push('');
  lines.push('- Ảnh biểu đồ: `report/figures/tronghieu/autocannon-results.png`');
  lines.push('- Dữ liệu JSON gốc: `docs/loadtest-autocannon-results.json`');
  lines.push('');

  return `${lines.join('\n')}\n`;
}

async function main() {
  const targets = await resolveTargets();
  const endpoints = [
    {
      key: 'showtimes',
      label: 'API Lịch chiếu (Showtimes List)',
      path: `/api/v1/showtimes?date=${encodeURIComponent(targets.date)}&pageSize=50`,
      targetMs: 200,
    },
    {
      key: 'seat_status',
      label: 'API Trạng thái ghế (Seat Status)',
      path: `/api/v1/showtimes/${encodeURIComponent(targets.showtimeId)}/seats`,
      targetMs: 100,
    },
  ];

  const report = {
    measuredAt: new Date().toISOString(),
    apiOrigin,
    warmupSeconds,
    durationSeconds,
    connections,
    targets,
    environment: {
      platform: os.platform(),
      arch: os.arch(),
      nodeVersion: process.version,
      cpuCount: os.cpus().length,
    },
    endpoints: [],
  };

  for (const ep of endpoints) {
    const fullUrl = `${apiOrigin}${ep.path}`;
    process.stdout.write(`\n[autocannon] Warm-up ${ep.key} (${warmupSeconds}s): ${fullUrl}\n`);
    runAutocannon({ url: fullUrl, conn: Math.min(10, connections[0]), duration: warmupSeconds });

    const runs = [];
    for (const conn of connections) {
      process.stdout.write(`[autocannon] Running ${ep.key} with c=${conn}, d=${durationSeconds}s...\n`);
      const raw = runAutocannon({ url: fullUrl, conn, duration: durationSeconds });
      const summary = summarizeRun(raw, conn, durationSeconds);
      runs.push(summary);
      if (summary.status429 > 0) {
        console.warn(
          `[autocannon] WARNING: Received ${summary.status429} HTTP 429 responses. Raise GLOBAL_RATE_LIMIT_MAX and SEAT_POLLING_RATE_LIMIT_MAX before running load tests.`,
        );
      }
    }

    report.endpoints.push({ ...ep, runs });
  }

  await fs.mkdir(path.dirname(outputJsonPath), { recursive: true });
  await fs.writeFile(outputJsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await fs.writeFile(outputMdPath, buildMarkdownReport(report), 'utf8');

  process.stdout.write(`\nSaved JSON results: ${outputJsonPath}\n`);
  process.stdout.write(`Saved Markdown report: ${outputMdPath}\n`);

  if (shouldRenderCharts) {
    const chartPath = await renderAutocannonChart(report);
    process.stdout.write(`Generated chart PNG: ${chartPath}\n`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
