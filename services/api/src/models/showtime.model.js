import { db } from '../db/knex.js';

const TIME_ZONE = 'Asia/Ho_Chi_Minh';

const TIME_SLOT_RANGES = {
  morning: ['06:00', '12:00'],
  afternoon: ['12:00', '18:00'],
  evening: ['18:00', '24:00'],
  night: ['00:00', '06:00'],
};

export function createShowtimeModel(connection = db) {
  return {
    async listShowtimes({ cinemaId, date, format, timeSlot }) {
      const [startTime, endTime] = timeSlot
        ? TIME_SLOT_RANGES[timeSlot]
        : ['00:00', '00:00'];

      const endDayOffset = timeSlot
        ? 0
        : 1;

      const query = connection('showtimes as st')
        .join('movies as m', 'm.id', 'st.movie_id')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .select(
          'st.id',
          'st.format',
          'st.starts_at',
          'st.ends_at',
          'st.status',
          'm.id as movie_id',
          'm.title as movie_title',
          'm.slug as movie_slug',
          'm.poster_url',
          'm.duration_minutes',
          'm.age_rating',
          'c.id as cinema_id',
          'c.name as cinema_name',
          'c.address as cinema_address',
          'c.city as cinema_city',
          'sc.id as screen_id',
          'sc.name as screen_name',
        )
        .where('st.status', 'on_sale')
        .where('c.is_active', true)
        .where('sc.is_active', true)
        .whereRaw(
          `st.starts_at >= (?::date + ?::time) AT TIME ZONE '${TIME_ZONE}'`,
          [date, startTime],
        )
        .whereRaw(
          `st.starts_at < ((?::date + (? * INTERVAL '1 day')) + ?::time) AT TIME ZONE '${TIME_ZONE}'`,
          [date, endDayOffset, endTime],
        );

      if (cinemaId) {
        query.where('c.id', cinemaId);
      }

      if (format) {
        query.where('st.format', format);
      }

      return query
        .orderBy('st.starts_at', 'asc')
        .orderBy('c.name', 'asc')
        .orderBy('sc.name', 'asc');
    },
  };
}
