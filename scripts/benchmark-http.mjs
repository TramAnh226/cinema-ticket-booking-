import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const web = process.env.WEB_ORIGIN || 'http://localhost:5173';
const api = process.env.API_ORIGIN || 'http://localhost:4000';
const slug = process.env.MOVIE_SLUG;
if (!slug) throw new Error('Set MOVIE_SLUG');
const details = await fetch(`${api}/api/v1/movies/by-slug/${slug}`);
if (!details.ok) throw new Error(`Movie request: ${details.status}`);
const movie = (await details.json()).data;
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
let showtime;
let showDate;
for (let day = 0; day <= 10 && !showtime; day += 1) {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + day);
  showDate = date.toISOString().slice(0, 10);
  const response = await fetch(`${api}/api/v1/showtimes?date=${showDate}&pageSize=20`);
  if (!response.ok) throw new Error(`Showtime request: ${response.status}`);
  showtime = (await response.json()).data[0];
}
if (!showtime) throw new Error('No future seeded showtime');
async function timed(url) {
  const started = performance.now();
  const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
  const headers = performance.now();
  const body = await res.arrayBuffer();
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}; do not count errors as fast responses`);
  return {
    totalMs: performance.now() - started,
    ttfbMs: headers - started,
    decodedBytes: body.byteLength,
  };
}
const cases = [
  { name: 'movie-list-api', urls: [`${api}/api/v1/movies?page=1&pageSize=10`] },
  { name: 'showtime-list-api', urls: [`${api}/api/v1/showtimes?date=${showDate}&pageSize=20`] },
  { name: 'seat-status-api', urls: [`${api}/api/v1/showtimes/${showtime.id}/seats`] },
  { name: 'csr-http', urls: [`${web}/movies/${slug}`, `${api}/api/v1/movies/by-slug/${slug}`] },
  { name: 'ssr-http', urls: [`${api}/share/movies/${slug}`] },
];
const results = {
  measuredAt: new Date().toISOString(),
  sourceCommit: process.env.PERF_COMMIT,
  node: process.version,
  iterations: 20,
  warmups: 3,
  slug: movie.slug,
  showDate,
  showtimeId: showtime.id,
  note: 'One sequential client; local Docker. CSR is HTML + detail API, not browser render or complete page content.',
  cases: [],
};
for (const entry of cases) {
  const samples = [];
  for (let i = -3; i < 20; i += 1) {
    const requests = [];
    for (const url of entry.urls) requests.push(await timed(url));
    if (i >= 0)
      samples.push({
        totalMs: requests.reduce((sum, r) => sum + r.totalMs, 0),
        decodedBytes: requests.reduce((sum, r) => sum + r.decodedBytes, 0),
        requests,
      });
  }
  const sorted = samples.map((s) => s.totalMs).sort((a, b) => a - b);
  results.cases.push({
    ...entry,
    medianMs: (sorted[9] + sorted[10]) / 2,
    p95Ms: sorted[18],
    samples,
  });
}
const out = path.resolve(process.env.PERF_OUTPUT_DIR || 'tmp/performance');
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'http.json'), JSON.stringify(results, null, 2) + '\n');
process.stdout.write(
  JSON.stringify(
    results.cases.map(({ name, medianMs, p95Ms }) => ({ name, medianMs, p95Ms })),
    null,
    2,
  ) + '\n',
);
