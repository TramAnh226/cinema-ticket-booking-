import { db } from '../db/knex.js';

export function createSeatModel(connection = db) {
  return {
    async getSeatStatuses(showtimeId) {
      const result = await connection.raw(
        `
          WITH target_showtime AS (
            SELECT id, screen_id
            FROM showtimes
            WHERE id = ?
          )
          SELECT
            s.id AS seat_id,
            s.row_label,
            s.col_number,
            s.seat_type,
            CASE
              WHEN b.id IS NOT NULL THEN 'booked'
              WHEN sh.id IS NOT NULL THEN 'held'
              ELSE 'available'
            END AS status,
            CASE
              WHEN b.id IS NULL THEN sh.expires_at
              ELSE NULL
            END AS expires_at
          FROM target_showtime ts
          LEFT JOIN seats s
            ON s.screen_id = ts.screen_id
            AND s.is_active = true
          LEFT JOIN seat_holds sh
            ON sh.showtime_id = ts.id
            AND sh.seat_id = s.id
            AND sh.expires_at > NOW()
          LEFT JOIN booking_seats bs
            ON bs.showtime_id = ts.id
            AND bs.seat_id = s.id
          LEFT JOIN bookings b
            ON b.id = bs.booking_id
            AND b.showtime_id = ts.id
            AND b.status IN ('pending_payment', 'confirmed')
          ORDER BY s.row_label ASC, s.col_number ASC
        `,
        [showtimeId],
      );

      const rows = result.rows;

      // Khong co showtime tuong ung.
      if (rows.length === 0) return null;

      // Showtime ton tai nhung chua co ghe hoat dong.
      return rows
        .filter((row) => row.seat_id !== null)
        .map((row) => ({
          id: row.seat_id,
          row_label: row.row_label,
          col_number: row.col_number,
          seat_type: row.seat_type,
          status: row.status,
          expires_at: row.expires_at,
        }));
    },
  };
}
