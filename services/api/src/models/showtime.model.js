import { getVietnamDayType } from '@cinema/shared';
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
    async listShareShowtimes(movieId) {
      return connection('showtimes as st')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .select(
          'st.id',
          'st.starts_at as startsAt',
          'st.format',
          'c.name as cinemaName',
          'sc.name as screenName',
        )
        .where('st.movie_id', movieId)
        .where('st.status', 'on_sale')
        .where('st.starts_at', '>', connection.fn.now())
        .where('c.is_active', true)
        .where('sc.is_active', true)
        .orderBy('st.starts_at', 'asc')
        .limit(30);
    },

    async listShowtimes({ cinemaId, date, format, timeSlot }) {
      const [startTime, endTime] = timeSlot
        ? TIME_SLOT_RANGES[timeSlot]
        : ['00:00', '00:00'];

      const endDayOffset = timeSlot ? 0 : 1;

      const query = connection('showtimes as st')
        .join('movies as m', 'm.id', 'st.movie_id')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .select(
          'st.id',
          'st.format',
          'st.starts_at as startsAt',
          'st.ends_at as endsAt',
          'st.status',
          'm.id as movieId',
          'm.title as movieTitle',
          'm.slug as movieSlug',
          'm.poster_url as posterUrl',
          'm.duration_minutes as durationMinutes',
          'm.age_rating as ageRating',
          'c.id as cinemaId',
          'c.name as cinemaName',
          'c.address as cinemaAddress',
          'c.city as cinemaCity',
          'sc.id as screenId',
          'sc.name as screenName',
        )
        .where('st.status', 'on_sale')
        .where('c.is_active', true)
        .where('sc.is_active', true)
        .whereRaw(
          `st.starts_at >= (?::date + ?::time) AT TIME ZONE '${TIME_ZONE}'`,
          [date, startTime],
        )
        .whereRaw(
          `st.starts_at < ((?::date + ?::int) + ?::time) AT TIME ZONE '${TIME_ZONE}'`,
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

    async getShowtimeById(showtimeId) {
      const showtime = await connection('showtimes as st')
        .join('movies as m', 'm.id', 'st.movie_id')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .select(
          'st.id',
          'm.id as movieId',
          'm.title as movieTitle',
          'm.poster_url as posterUrl',
          'c.id as cinemaId',
          'c.name as cinemaName',
          'sc.id as screenId',
          'sc.name as screenName',
          'st.starts_at as startsAt',
          'st.ends_at as endsAt',
          'st.format',
          'st.status',
        )
        .where('st.id', showtimeId)
        .where('c.is_active', true)
        .where('sc.is_active', true)
        .first();

      if (!showtime) {
        return null;
      }

      const dayType = getVietnamDayType(showtime.startsAt);

      const pricingRule = await connection('pricing_rules')
        .select(
          'base_price as basePrice',
          'format_surcharge as formatSurcharge',
          'vip_multiplier as vipMultiplier',
          'couple_multiplier as coupleMultiplier',
        )
        .where({
          format: showtime.format,
          day_type: dayType,
        })
        .first();

      return {
        ...showtime,
        pricing: pricingRule
          ? {
              basePrice: Number(pricingRule.basePrice),
              formatSurcharge: Number(pricingRule.formatSurcharge),
              vipMultiplier: Number(pricingRule.vipMultiplier),
              coupleMultiplier: Number(pricingRule.coupleMultiplier),
            }
          : null,
      };
    },
  };
}
