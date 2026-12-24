import { db } from '../db/knex.js';

export function createSeatModel(connection = db) {
  return {
    async getSeatStatuses(showtimeId) {
      const result = await connection.raw(
        `
          WITH target_showtime AS (
            SELECT st.id, st.screen_id
            FROM showtimes st
            JOIN screens sc
              ON sc.id = st.screen_id
              AND sc.is_active = true
            JOIN cinemas c
              ON c.id = sc.cinema_id
              AND c.is_active = true
            WHERE st.id = ?
              AND st.status <> 'scheduled'
          )
          SELECT
            s.id AS id,
            s.row_label AS "rowLabel",
            s.col_number AS "colNumber",
            s.seat_type AS "seatType",
            CASE
              WHEN bs.id IS NOT NULL THEN 'booked'
              WHEN sh.id IS NOT NULL THEN 'held'
              ELSE 'available'
            END AS status,
            CASE
              WHEN bs.id IS NULL THEN sh.expires_at
              ELSE NULL
            END AS "expiresAt"
          FROM target_showtime ts
          LEFT JOIN seats s
            ON s.screen_id = ts.screen_id
            AND s.is_active = true
          LEFT JOIN seat_hold_items shi
            ON shi.showtime_id = ts.id
            AND shi.seat_id = s.id
          LEFT JOIN seat_holds sh
            ON sh.id = shi.hold_id
            AND sh.status = 'active'
            AND sh.expires_at > NOW()
          LEFT JOIN booking_seats bs
            ON bs.showtime_id = ts.id
            AND bs.seat_id = s.id
            AND bs.active = true
          ORDER BY s.row_label ASC, s.col_number ASC
        `,
        [showtimeId],
      );

      const rows = result.rows;

      if (rows.length === 0) return null;

      return rows
        .filter((row) => row.id !== null)
        .map((row) => ({
          id: row.id,
          rowLabel: row.rowLabel,
          colNumber: row.colNumber,
          seatType: row.seatType,
          status: row.status,
          expiresAt: row.expiresAt,
        }));
    },
  };
}
