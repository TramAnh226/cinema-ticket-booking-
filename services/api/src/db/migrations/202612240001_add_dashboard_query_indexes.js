export async function up(knex) {
  await knex.raw(`
    CREATE INDEX idx_showtimes_analytics_range
    ON showtimes (starts_at, screen_id, movie_id)
  `);
  await knex.raw(`
    CREATE INDEX idx_bookings_analytics_showtime_status
    ON bookings (showtime_id, status) INCLUDE (total_amount)
  `);
  await knex.raw(`
    CREATE INDEX idx_seats_active_screen_order
    ON seats (screen_id, row_label, col_number)
    WHERE is_active = true
  `);
}

export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS idx_seats_active_screen_order');
  await knex.raw('DROP INDEX IF EXISTS idx_bookings_analytics_showtime_status');
  await knex.raw('DROP INDEX IF EXISTS idx_showtimes_analytics_range');
}
