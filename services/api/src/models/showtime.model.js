import { getVietnamDayType } from '@cinema/shared';
import { db } from '../db/knex.js';

const TIME_ZONE = 'Asia/Ho_Chi_Minh';

const TIME_SLOT_RANGES = {
  morning: ['06:00', '12:00'],
  afternoon: ['12:00', '18:00'],
  evening: ['18:00', '24:00'],
  night: ['00:00', '06:00'],
};

const ALLOWED_NEXT_STATUS = {
  scheduled: 'on_sale',
  on_sale: 'started',
  started: 'completed',
};

function makeDomainError(statusCode, code, message) {
  return Object.assign(new Error(message), { statusCode, code });
}

function toShowtimeOpsDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    movieId: row.movieId,
    movieTitle: row.movieTitle,
    cinemaId: row.cinemaId,
    cinemaName: row.cinemaName,
    screenId: row.screenId,
    screenName: row.screenName,
    format: row.format,
    startsAt: row.startsAt instanceof Date ? row.startsAt.toISOString() : String(row.startsAt),
    endsAt: row.endsAt instanceof Date ? row.endsAt.toISOString() : String(row.endsAt),
    status: row.status,
  };
}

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

    async listShowtimes({
      cinemaId,
      movieId,
      date,
      format,
      timeSlot,
      page = 1,
      pageSize = 20,
    }) {
      const [startTime, endTime] = timeSlot
        ? TIME_SLOT_RANGES[timeSlot]
        : ['00:00', '00:00'];

      const endDayOffset = timeSlot ? 0 : 1;

      const applyFilters = (query) => {
        query
          .where('st.status', 'on_sale')
          .where('st.starts_at', '>', connection.fn.now())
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

        if (movieId) {
          query.where('st.movie_id', movieId);
        }

        if (format) {
          query.where('st.format', format);
        }
      };

      const [rows, countRow] = await Promise.all([
        connection('showtimes as st')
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
          .modify(applyFilters)
          .orderBy('st.starts_at', 'asc')
          .orderBy('c.name', 'asc')
          .orderBy('sc.name', 'asc')
          .orderBy('st.id', 'asc')
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        connection('showtimes as st')
          .join('screens as sc', 'sc.id', 'st.screen_id')
          .join('cinemas as c', 'c.id', 'sc.cinema_id')
          .modify(applyFilters)
          .count('* as total')
          .first(),
      ]);

      const total = Number(countRow?.total ?? 0);
      return {
        data: rows,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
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
        .whereNot('st.status', 'scheduled')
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

    async listAdminShowtimes({
      cinemaId,
      screenId,
      movieId,
      date,
      status,
      format,
      allowedCinemaIds,
    } = {}) {
      if (Array.isArray(allowedCinemaIds) && allowedCinemaIds.length === 0) {
        return [];
      }

      const query = connection('showtimes as st')
        .join('movies as m', 'm.id', 'st.movie_id')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .select(
          'st.id',
          'st.movie_id as movieId',
          'm.title as movieTitle',
          'c.id as cinemaId',
          'c.name as cinemaName',
          'st.screen_id as screenId',
          'sc.name as screenName',
          'st.format',
          'st.starts_at as startsAt',
          'st.ends_at as endsAt',
          'st.status',
        );

      if (Array.isArray(allowedCinemaIds)) {
        query.whereIn('sc.cinema_id', allowedCinemaIds);
      }
      if (cinemaId) query.where('sc.cinema_id', cinemaId);
      if (screenId) query.where('st.screen_id', screenId);
      if (movieId) query.where('st.movie_id', movieId);
      if (status) query.where('st.status', status);
      if (format) query.where('st.format', format);
      if (date) {
        query
          .whereRaw(`st.starts_at >= (?::date + '00:00'::time) AT TIME ZONE '${TIME_ZONE}'`, [date])
          .whereRaw(
            `st.starts_at < ((?::date + 1) + '00:00'::time) AT TIME ZONE '${TIME_ZONE}'`,
            [date],
          );
      }

      const rows = await query.orderBy('st.starts_at', 'asc').orderBy('st.id', 'asc');
      return rows.map(toShowtimeOpsDto);
    },

    async findScreenCinemaId(screenId) {
      const row = await connection('screens as sc')
        .join('cinemas as c', 'c.id', 'sc.cinema_id')
        .select('sc.cinema_id as cinemaId')
        .where('sc.id', screenId)
        .first();
      return row ? row.cinemaId : null;
    },

    async findShowtimeScope(showtimeId) {
      const row = await connection('showtimes as st')
        .join('screens as sc', 'sc.id', 'st.screen_id')
        .select('st.id', 'sc.cinema_id as cinemaId', 'st.status')
        .where('st.id', showtimeId)
        .first();
      return row ?? null;
    },

    async createShowtime({ movieId, screenId, format, startsAt, endsAt }) {
      return connection.transaction(async (trx) => {
        const movie = await trx('movies')
          .select('id', 'title', 'status', 'duration_minutes')
          .where({ id: movieId })
          .forUpdate()
          .first();
        if (!movie) {
          throw makeDomainError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
        }
        if (movie.status === 'ended') {
          throw makeDomainError(409, 'MOVIE_ENDED', 'Phim đã ngừng chiếu');
        }

        const durationMs = new Date(endsAt).getTime() - new Date(startsAt).getTime();
        if (durationMs < movie.duration_minutes * 60_000) {
          throw makeDomainError(
            400,
            'VALIDATION_ERROR',
            'Thời lượng suất chiếu ngắn hơn thời lượng phim',
          );
        }

        const screen = await trx('screens as sc')
          .join('cinemas as c', 'c.id', 'sc.cinema_id')
          .select('sc.id', 'sc.name as screenName', 'sc.cinema_id as cinemaId', 'c.name as cinemaName')
          .where('sc.id', screenId)
          .where('sc.is_active', true)
          .where('c.is_active', true)
          .forUpdate()
          .first();
        if (!screen) {
          throw makeDomainError(404, 'SCREEN_NOT_FOUND', 'Không tìm thấy phòng chiếu đang hoạt động');
        }

        const overlap = await trx('showtimes')
          .select('id')
          .where('screen_id', screenId)
          .where('starts_at', '<', endsAt)
          .where('ends_at', '>', startsAt)
          .first();
        if (overlap) {
          throw makeDomainError(409, 'SHOWTIME_OVERLAP', 'Khung giờ bị trùng với suất chiếu khác');
        }

        const [created] = await trx('showtimes')
          .insert({
            movie_id: movieId,
            screen_id: screenId,
            format,
            starts_at: startsAt,
            ends_at: endsAt,
            status: 'scheduled',
          })
          .returning(['id', 'movie_id', 'screen_id', 'format', 'starts_at', 'ends_at', 'status']);

        return toShowtimeOpsDto({
          id: created.id,
          movieId: created.movie_id,
          movieTitle: movie.title,
          cinemaId: screen.cinemaId,
          cinemaName: screen.cinemaName,
          screenId: created.screen_id,
          screenName: screen.screenName,
          format: created.format,
          startsAt: created.starts_at,
          endsAt: created.ends_at,
          status: created.status,
        });
      });
    },

    async updateShowtime(id, patch) {
      return connection.transaction(async (trx) => {
        const current = await trx('showtimes').where({ id }).forUpdate().first();
        if (!current) {
          throw makeDomainError(404, 'NOT_FOUND', 'Không tìm thấy suất chiếu');
        }
        if (current.status !== 'scheduled') {
          throw makeDomainError(
            409,
            'SHOWTIME_NOT_EDITABLE',
            'Chỉ có thể chỉnh sửa suất chiếu ở trạng thái scheduled',
          );
        }

        const nextMovieId = patch.movieId ?? current.movie_id;
        const nextScreenId = patch.screenId ?? current.screen_id;
        const nextFormat = patch.format ?? current.format;
        const nextStartsAt = patch.startsAt ?? current.starts_at;
        const nextEndsAt = patch.endsAt ?? current.ends_at;

        const nextStartsMs = new Date(nextStartsAt).getTime();
        const nextEndsMs = new Date(nextEndsAt).getTime();
        if (nextEndsMs <= nextStartsMs) {
          throw makeDomainError(
            400,
            'VALIDATION_ERROR',
            'Thời gian kết thúc phải sau thời gian bắt đầu',
          );
        }

        const movie = await trx('movies')
          .select('id', 'title', 'status', 'duration_minutes')
          .where({ id: nextMovieId })
          .forUpdate()
          .first();
        if (!movie) {
          throw makeDomainError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
        }

        if (movie.status === 'ended') {
          throw makeDomainError(409, 'MOVIE_ENDED', 'Phim đã ngừng chiếu');
        }

        if (
          patch.startsAt !== undefined ||
          patch.endsAt !== undefined ||
          patch.movieId !== undefined
        ) {
          if (nextEndsMs - nextStartsMs < movie.duration_minutes * 60_000) {
            throw makeDomainError(
              400,
              'VALIDATION_ERROR',
              'Thời lượng suất chiếu ngắn hơn thời lượng phim',
            );
          }
        }

        const screen = await trx('screens as sc')
          .join('cinemas as c', 'c.id', 'sc.cinema_id')
          .select('sc.id', 'sc.name as screenName', 'sc.cinema_id as cinemaId', 'c.name as cinemaName')
          .where('sc.id', nextScreenId)
          .where('sc.is_active', true)
          .where('c.is_active', true)
          .forUpdate()
          .first();
        if (!screen) {
          throw makeDomainError(404, 'SCREEN_NOT_FOUND', 'Không tìm thấy phòng chiếu đang hoạt động');
        }

        const overlap = await trx('showtimes')
          .select('id')
          .where('screen_id', nextScreenId)
          .whereNot('id', current.id)
          .where('starts_at', '<', nextEndsAt)
          .where('ends_at', '>', nextStartsAt)
          .first();
        if (overlap) {
          throw makeDomainError(409, 'SHOWTIME_OVERLAP', 'Khung giờ bị trùng với suất chiếu khác');
        }

        const [updated] = await trx('showtimes')
          .where({ id: current.id })
          .update({
            movie_id: nextMovieId,
            screen_id: nextScreenId,
            format: nextFormat,
            starts_at: nextStartsAt,
            ends_at: nextEndsAt,
            updated_at: trx.fn.now(),
          })
          .returning(['id', 'movie_id', 'screen_id', 'format', 'starts_at', 'ends_at', 'status']);

        return toShowtimeOpsDto({
          id: updated.id,
          movieId: updated.movie_id,
          movieTitle: movie.title,
          cinemaId: screen.cinemaId,
          cinemaName: screen.cinemaName,
          screenId: updated.screen_id,
          screenName: screen.screenName,
          format: updated.format,
          startsAt: updated.starts_at,
          endsAt: updated.ends_at,
          status: updated.status,
        });
      });
    },

    async updateShowtimeStatus(id, nextStatus) {
      return connection.transaction(async (trx) => {
        const current = await trx('showtimes').where({ id }).forUpdate().first();
        if (!current) {
          throw makeDomainError(404, 'NOT_FOUND', 'Không tìm thấy suất chiếu');
        }

        if (ALLOWED_NEXT_STATUS[current.status] !== nextStatus) {
          throw makeDomainError(
            409,
            'INVALID_SHOWTIME_STATUS_TRANSITION',
            'Chuyển trạng thái suất chiếu không hợp lệ',
          );
        }

        const movie = await trx('movies')
          .select('id', 'status')
          .where({ id: current.movie_id })
          .forUpdate()
          .first();
        if (!movie) {
          throw makeDomainError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
        }
        if (movie.status === 'ended' && nextStatus !== 'completed') {
          throw makeDomainError(409, 'MOVIE_ENDED', 'Phim đã ngừng chiếu');
        }

        const [updated] = await trx('showtimes')
          .where({ id: current.id })
          .update({
            status: nextStatus,
            updated_at: trx.fn.now(),
          })
          .returning(['id', 'movie_id', 'screen_id', 'format', 'starts_at', 'ends_at', 'status']);

        const meta = await trx('screens as sc')
          .join('cinemas as c', 'c.id', 'sc.cinema_id')
          .join('movies as m', 'm.id', trx.raw('?', [updated.movie_id]))
          .select('m.title as movieTitle', 'c.id as cinemaId', 'c.name as cinemaName', 'sc.name as screenName')
          .where('sc.id', updated.screen_id)
          .first();

        return toShowtimeOpsDto({
          id: updated.id,
          movieId: updated.movie_id,
          movieTitle: meta?.movieTitle,
          cinemaId: meta?.cinemaId,
          cinemaName: meta?.cinemaName,
          screenId: updated.screen_id,
          screenName: meta?.screenName,
          format: updated.format,
          startsAt: updated.starts_at,
          endsAt: updated.ends_at,
          status: updated.status,
        });
      });
    },
  };
}
