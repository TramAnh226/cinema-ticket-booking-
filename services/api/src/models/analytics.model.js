import { BOOKING_STATUSES, SHOWTIME_STATUSES, TIMEZONE } from '@cinema/shared';
import { db } from '../db/knex.js';

function dateBucket(query, connection) {
  return query.select(connection.raw("date_trunc('day', st.starts_at AT TIME ZONE ?)::date::text as date", [TIMEZONE]));
}

function analyticsBase(connection, { from, to, cinemaIds = null }) {
  const query = connection('showtimes as st')
    .join('movies as m', 'm.id', 'st.movie_id')
    .join('screens as sc', 'sc.id', 'st.screen_id')
    .join('cinemas as c', 'c.id', 'sc.cinema_id')
    .whereIn('st.status', [SHOWTIME_STATUSES.ON_SALE, SHOWTIME_STATUSES.STARTED, SHOWTIME_STATUSES.COMPLETED])
    .where('st.starts_at', '>=', from)
    .where('st.starts_at', '<', to);

  if (Array.isArray(cinemaIds)) query.whereIn('c.id', cinemaIds);
  return query;
}

function metricsFor(connection, base, groupColumn = null) {
  // Limit the booking aggregation before touching bookings. The dashboard
  // base already contains the requested date/cinema/status scope; reusing it
  // here prevents historical bookings outside that scope from being scanned
  // and then discarded by the outer join.
  const filteredShowtimes = base.clone().select('st.id as showtime_id').distinct();
  const seats = connection('seats as s')
    .select('s.screen_id')
    .count('* as capacity')
    .where('s.is_active', true)
    .groupBy('s.screen_id');
  const bookingRows = connection('bookings as b')
    .join(filteredShowtimes.as('filtered_showtimes'), 'filtered_showtimes.showtime_id', 'b.showtime_id')
    .leftJoin('booking_seats as bs', function joinActiveSeats() {
      this.on('bs.booking_id', '=', 'b.id').andOn('bs.active', '=', connection.raw('true'));
    })
    .whereIn('b.status', [BOOKING_STATUSES.CONFIRMED, BOOKING_STATUSES.CHECKED_IN])
    .select('b.id', 'b.showtime_id', 'b.total_amount')
    .count('bs.id as tickets')
    .groupBy('b.id', 'b.showtime_id', 'b.total_amount');
  const bookingStats = connection.from(bookingRows.as('booking_rows'))
    .select('showtime_id')
    .sum('total_amount as revenue')
    .count('* as bookings')
    .sum('tickets as tickets')
    .groupBy('showtime_id');

  const query = base.clone()
    .leftJoin(seats.as('seat_capacity'), 'seat_capacity.screen_id', 'st.screen_id')
    .leftJoin(bookingStats.as('booking_stats'), 'booking_stats.showtime_id', 'st.id')
    .select(
      connection.raw('coalesce(sum(booking_stats.revenue), 0)::numeric as revenue'),
      connection.raw('coalesce(sum(booking_stats.bookings), 0)::integer as bookings'),
      connection.raw('coalesce(sum(booking_stats.tickets), 0)::integer as tickets'),
      connection.raw('coalesce(sum(seat_capacity.capacity), 0)::integer as capacity'),
    );

  if (groupColumn === 'date') dateBucket(query, connection);
  if (groupColumn === 'movie') query.select('m.id as id', 'm.title as label');
  if (groupColumn === 'cinema') query.select('c.id as id', 'c.name as label');
  if (groupColumn === 'date') query.groupBy('date');
  if (groupColumn === 'movie') query.groupBy('m.id', 'm.title');
  if (groupColumn === 'cinema') query.groupBy('c.id', 'c.name');
  return query;
}

function mapMetric(row) {
  const capacity = Number(row.capacity || 0);
  const tickets = Number(row.tickets || 0);
  return {
    ...(row.date ? { date: row.date } : {}),
    ...(row.id ? { id: row.id, label: row.label } : {}),
    revenue: Number(row.revenue || 0),
    bookings: Number(row.bookings || 0),
    tickets,
    capacity,
    occupancyRate: capacity ? Number(((tickets / capacity) * 100).toFixed(1)) : 0,
  };
}

export function createAnalyticsModel(connection = db) {
  return {
    async getDashboard({ from, to, cinemaIds = null }) {
      if (Array.isArray(cinemaIds) && !cinemaIds.length) {
        return { totals: mapMetric({}), daily: [], movies: [], cinemas: [] };
      }
      const base = analyticsBase(connection, { from, to, cinemaIds });
      const [daily, movies, cinemas] = await Promise.all([
        metricsFor(connection, base, 'date').orderBy('date', 'asc'),
        metricsFor(connection, base, 'movie').orderBy('revenue', 'desc').limit(10),
        metricsFor(connection, base, 'cinema').orderBy('revenue', 'desc'),
      ]);
      const totals = daily.reduce(
        (sum, row) => ({
          revenue: sum.revenue + Number(row.revenue || 0),
          bookings: sum.bookings + Number(row.bookings || 0),
          tickets: sum.tickets + Number(row.tickets || 0),
          capacity: sum.capacity + Number(row.capacity || 0),
        }),
        { revenue: 0, bookings: 0, tickets: 0, capacity: 0 },
      );
      return {
        totals: mapMetric(totals),
        daily: daily.map(mapMetric),
        movies: movies.map(mapMetric),
        cinemas: cinemas.map(mapMetric),
      };
    },
  };
}
