# CSR and SSR comparison

After starting the web app and API against the same seeded database, run:

```powershell
$env:MOVIE_SLUG = 'a-seeded-movie-slug'
$env:WEB_ORIGIN = 'http://localhost:5173'
$env:API_ORIGIN = 'http://localhost:4000'
$env:SSR_ORIGIN = 'http://localhost:4000'
$env:BENCH_ITERATIONS = '20'
npm.cmd run benchmark:csr-ssr
```

The script warms both paths three times and then records median/p95 request
latency and response bytes. CSR is measured as the SPA route followed by its
movie detail API request. SSR is measured as one `/share/movies/:slug` request.
Use the same machine, database, slug, network and app build for both paths, and
repeat the run before comparing changes.

This is a dependency-free HTTP critical-request comparison. It does not execute
the SPA in a browser, so it excludes JavaScript download/parse, hydration and
paint. Do not describe its timings as FCP/LCP or full user-perceived page load.
For browser rendering metrics, run Lighthouse against both pages and record the
Lighthouse version, device profile and results alongside this output.
