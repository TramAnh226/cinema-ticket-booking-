import { performance } from 'node:perf_hooks';

const slug = process.env.MOVIE_SLUG;
const webOrigin = process.env.WEB_ORIGIN || 'http://localhost:5173';
const apiOrigin = process.env.API_ORIGIN || 'http://localhost:4000';
const ssrOrigin = process.env.SSR_ORIGIN || apiOrigin;
const iterations = Number(process.env.BENCH_ITERATIONS || 20);

if (!slug) {
  throw new Error('Set MOVIE_SLUG to a seeded movie slug before running the benchmark.');
}
if (!Number.isInteger(iterations) || iterations < 5) {
  throw new Error('BENCH_ITERATIONS must be an integer of at least 5.');
}

async function timedFetch(url) {
  const startedAt = performance.now();
  const response = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
  const headersAt = performance.now();
  const body = await response.arrayBuffer();
  const finishedAt = performance.now();
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return {
    ttfbMs: headersAt - startedAt,
    totalMs: finishedAt - startedAt,
    bytes: body.byteLength,
  };
}

async function measureCsr() {
  const page = await timedFetch(new URL(`/movies/${encodeURIComponent(slug)}`, webOrigin));
  const data = await timedFetch(new URL(`/api/v1/movies/by-slug/${encodeURIComponent(slug)}`, apiOrigin));
  return { totalMs: page.totalMs + data.totalMs, bytes: page.bytes + data.bytes };
}

async function measureSsr() {
  return timedFetch(new URL(`/share/movies/${encodeURIComponent(slug)}`, ssrOrigin));
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
  return { median: Number(median.toFixed(1)), p95: Number(p95.toFixed(1)) };
}

async function run(name, measure) {
  for (let index = 0; index < 3; index += 1) await measure();
  const samples = [];
  for (let index = 0; index < iterations; index += 1) samples.push(await measure());
  return {
    name,
    iterations,
    totalMs: summarize(samples.map((sample) => sample.totalMs)),
    bytes: summarize(samples.map((sample) => sample.bytes)),
    ...(name === 'SSR' ? { ttfbMs: summarize(samples.map((sample) => sample.ttfbMs)) } : {}),
  };
}

const results = [await run('CSR', measureCsr), await run('SSR', measureSsr)];
process.stdout.write(`${JSON.stringify({ slug, webOrigin, apiOrigin, ssrOrigin, results }, null, 2)}\n`);
