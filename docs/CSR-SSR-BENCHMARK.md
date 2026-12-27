# CSR and SSR comparison

New report snapshot: [26/12/2026 measurements](PERFORMANCE-MEASUREMENTS.md)
records both HTTP samples and Lighthouse Desktop results for commit `c4f3e14`.
The PR #77 numbers below remain a separate historical run, not a controlled
before/after comparison with the newer snapshot.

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

## Recorded HTTP results

[PR #77](https://github.com/TramAnh226/cinema-ticket-booking-/pull/77)
used a local SPA build and Core API on Windows with Node.js 24.15.0 and
PostgreSQL 17. Both paths used `bat-ca-ba-tay-2026`, with three warm-ups
followed by 20 measured runs per path.

| HTTP path | Median | p95 |
| --- | ---: | ---: |
| CSR: SPA HTML then movie detail API | 16.4 ms | 28.0 ms |
| SSR: share HTML including showtimes | 28.8 ms | 38.3 ms |

CSR had lower HTTP latency in this run. The responses contained different
content, and the script did not measure how quickly a viewer saw the movie.
