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

The issue targets are under 200 ms for list queries and under 100 ms for seat
status. Query latency depends on data volume, cache state, and database size; do
not treat the target as verified until the output is attached to the PR.
