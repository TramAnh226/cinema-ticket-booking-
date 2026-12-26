# Dashboard analytics performance checks

This note records the query paths and repeatable checks for issue #18. Run these
against a disposable PostgreSQL database with representative bookings, not the
production database. Record the output and row counts in the pull request before
claiming a latency target.

## Index rationale

- `idx_showtimes_analytics_range` supports the dashboard's time range scan and
  supplies the screen/movie keys used by its joins.
- `idx_bookings_analytics_showtime_status` supports the per-showtime booking
  aggregation and keeps the amount available from the index.
- `idx_seats_active_screen_order` supports seat status reads by screen, filters
  inactive seats out of the index and preserves the requested row/column order.
- Seat holds and active booking seats already have unique `(showtime_id, seat_id)`
  indexes, so the migration does not add duplicate indexes for those joins.

## EXPLAIN ANALYZE

Use the actual values from the dashboard request and a showtime with a normal
seat map. Run each query after applying migrations and seeding representative
data. Capture `Planning Time`, `Execution Time`, buffers, and the chosen index.

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT st.id, st.screen_id, st.movie_id
FROM showtimes AS st
WHERE st.starts_at >= TIMESTAMPTZ '2026-12-01 00:00:00+00'
  AND st.starts_at < TIMESTAMPTZ '2027-01-01 00:00:00+00';

EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT b.showtime_id,
       b.status,
       sum(b.total_amount)
FROM bookings AS b
WHERE b.showtime_id = '00000000-0000-4000-8000-000000000001'
GROUP BY b.showtime_id, b.status;

EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT s.id, s.row_label, s.col_number
FROM seats AS s
WHERE s.screen_id = '00000000-0000-4000-8000-000000000001'
  AND s.is_active = true
ORDER BY s.row_label, s.col_number;
```

## Measured SQL execution times

[PR #76](https://github.com/TramAnh226/cinema-ticket-booking-/pull/76)
measured the actual model SQL on local PostgreSQL 17 using
`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`, not just the examples above.
Each median covers ten runs after one warm-up, excluding HTTP processing.

| Query | Before indexes | After indexes | Target |
| --- | ---: | ---: | ---: |
| Movie list (10 films, movie query only) | 0.188 ms | 0.212 ms | < 200 ms |
| Showtimes by day | 0.291 ms | 0.276 ms | < 200 ms |
| Seat status (55 seats) | 0.738 ms | 0.831 ms | < 100 ms |

All three met the targets on this seed (four showtimes, one booking).
Only the showtime query got faster. Repeat on representative data before
drawing conclusions about index benefits at scale.
