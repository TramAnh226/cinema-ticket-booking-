import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, platform, release, totalmem } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

if (!process.env.PERF_TOOLS_DIR || !process.env.CHROME_PATH || !process.env.MOVIE_SLUG) {
  throw new Error('Set PERF_TOOLS_DIR (Lighthouse install), CHROME_PATH and MOVIE_SLUG');
}
const requireTools = createRequire(path.resolve(process.env.PERF_TOOLS_DIR, 'package.json'));
const { default: lighthouse } = await import(pathToFileURL(requireTools.resolve('lighthouse')));
const { default: desktopConfig } = await import(
  pathToFileURL(requireTools.resolve('lighthouse/core/config/desktop-config.js'))
);
const { launch } = await import(pathToFileURL(requireTools.resolve('chrome-launcher')));
const out = path.resolve(process.env.PERF_OUTPUT_DIR || 'tmp/performance');
mkdirSync(out, { recursive: true });
const web = process.env.WEB_ORIGIN || 'http://localhost:5173';
const api = process.env.API_ORIGIN || 'http://localhost:4000';
const slug = process.env.MOVIE_SLUG;
const pages = [
  { name: 'home', url: `${web}/` },
  { name: 'movie-csr', url: `${web}/movies/${slug}` },
  { name: 'movie-ssr', url: `${api}/share/movies/${slug}` },
];
const results = {
  measuredAt: new Date().toISOString(),
  sourceCommit: process.env.PERF_COMMIT,
  host: {
    os: `${platform()} ${release()}`,
    cpu: cpus()[0].model,
    logicalCpus: cpus().length,
    memoryGiB: Math.round(totalmem() / 2 ** 30),
    node: process.version,
  },
  pages: [],
};
for (const target of pages) {
  const runs = [];
  for (let run = 1; run <= 3; run += 1) {
    const chrome = await launch({
      chromePath: process.env.CHROME_PATH,
      chromeFlags: ['--headless', '--no-sandbox', '--disable-dev-shm-usage'],
    });
    try {
      const result = await lighthouse(
        target.url,
        {
          port: chrome.port,
          output: ['json', 'html'],
          logLevel: 'error',
          onlyCategories: ['performance'],
        },
        desktopConfig,
      );
      if (result.lhr.runtimeError) throw new Error(JSON.stringify(result.lhr.runtimeError));
      const { lhr } = result;
      const row = {
        run,
        performance: lhr.categories.performance.score * 100,
        fcpMs: lhr.audits['first-contentful-paint'].numericValue,
        lcpMs: lhr.audits['largest-contentful-paint'].numericValue,
        tbtMs: lhr.audits['total-blocking-time'].numericValue,
        cls: lhr.audits['cumulative-layout-shift'].numericValue,
        speedIndexMs: lhr.audits['speed-index'].numericValue,
        warnings: lhr.runWarnings,
      };
      runs.push(row);
      results.lighthouseVersion = lhr.lighthouseVersion;
      results.browser = lhr.environment.hostUserAgent;
      results.config = lhr.configSettings;
      writeFileSync(
        path.join(out, `${target.name}-${run}.lhr.json.gz`),
        gzipSync(JSON.stringify(lhr)),
      );
      writeFileSync(path.join(out, `${target.name}-${run}.report.html`), result.report[1]);
      process.stdout.write(
        `${target.name} run ${run}: ${row.performance}, LCP ${row.lcpMs.toFixed(0)} ms\n`,
      );
    } finally {
      await chrome.kill();
    }
  }
  const byScore = [...runs].sort((a, b) => a.performance - b.performance);
  const representative = byScore[1];
  results.pages.push({
    ...target,
    runs,
    representativeRun: representative.run,
    medianPerformance: representative.performance,
  });
}
// New browser contexts, no interaction: route JS + CSS, not the sum of all lazy chunks.
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const target of results.pages) {
    const context = await browser.newContext({ viewport: { width: 1350, height: 940 } });
    const page = await context.newPage();
    const resources = new Map();
    const failures = [];
    page.on('response', (response) => {
      const type = response.request().resourceType();
      if (['script', 'stylesheet'].includes(type) && response.ok())
        resources.set(response.url(), type);
      if (response.status() >= 400 && response.status() !== 401)
        failures.push({ url: response.url(), status: response.status() });
    });
    await page.goto(target.url, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(out, `${target.name}.png`), fullPage: false });
    const assets = [];
    for (const [url, type] of resources) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Asset request failed: ${url}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      assets.push({
        path: new URL(url).pathname,
        type,
        bytes: bytes.length,
        gzipBytes: gzipSync(bytes, { level: 9 }).length,
      });
    }
    target.assets = assets;
    target.jsGzipBytes = assets
      .filter((a) => a.type === 'script')
      .reduce((sum, a) => sum + a.gzipBytes, 0);
    target.cssGzipBytes = assets
      .filter((a) => a.type === 'stylesheet')
      .reduce((sum, a) => sum + a.gzipBytes, 0);
    target.failedResources = failures;
    await context.close();
  }
  // Keep a reviewable screenshot of the representative Lighthouse report for each page.
  for (const target of results.pages) {
    const page = await browser.newPage({ viewport: { width: 1350, height: 1000 } });
    await page.goto(
      pathToFileURL(path.join(out, `${target.name}-${target.representativeRun}.report.html`)).href,
    );
    await page.waitForSelector('.lh-metric');
    await page.screenshot({ path: path.join(out, `${target.name}-lighthouse.png`) });
    await page.close();
  }
} finally {
  await browser.close();
}
results.toolVersions = {
  lighthouse: JSON.parse(readFileSync(requireTools.resolve('lighthouse/package.json'), 'utf8'))
    .version,
};
writeFileSync(path.join(out, 'browser.json'), JSON.stringify(results, null, 2) + '\n');
process.stdout.write('Saved browser.json, raw compressed Lighthouse reports and screenshots.\n');
