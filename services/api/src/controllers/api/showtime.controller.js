import { ROLES } from '@cinema/shared';
import { AppError } from '../../middlewares/errorHandler.js';

const DOMAIN_ERROR_STATUS = {
  SHOWTIME_OVERLAP: 409,
  SHOWTIME_NOT_EDITABLE: 409,
  INVALID_SHOWTIME_STATUS_TRANSITION: 409,
  MOVIE_NOT_FOUND: 404,
  SCREEN_NOT_FOUND: 404,
  NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
};

async function runShowtimeWrite(action) {
  try {
    return await action();
  } catch (err) {
    if (err instanceof AppError) throw err;
    const status = err?.statusCode || DOMAIN_ERROR_STATUS[err?.code];
    if (status && err?.code) {
      throw new AppError(status, err.code, err.message);
    }
    throw err;
  }
}

export function createShowtimeController(model) {
  return {
    async listShowtimes(req, res) {
      const result = await model.listShowtimes(req.validatedQuery);

      if (Array.isArray(result)) {
        res.json({ data: result });
        return;
      }

      res.json(result);
    },

    async getShowtimeById(req, res) {
      const showtime = await model.getShowtimeById(req.validatedParams.id);

      if (!showtime) {
        throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Không tìm thấy suất chiếu');
      }

      res.json({
        data: showtime,
      });
    },

    async listAdminShowtimes(req, res) {
      const query = req.validatedQuery;
      if (req.user.role === ROLES.MANAGER) {
        const cinemaIds = req.user.cinemaIds || [];
        if (query.cinemaId && !cinemaIds.includes(query.cinemaId)) {
          throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên');
        }
        const data = await model.listAdminShowtimes({ ...query, allowedCinemaIds: cinemaIds });
        res.json({ data });
        return;
      }

      const data = await model.listAdminShowtimes(query);
      res.json({ data });
    },

    async createShowtime(req, res) {
      const payload = req.validatedBody;
      if (req.user.role === ROLES.MANAGER) {
        const cinemaIds = req.user.cinemaIds || [];
        const targetCinemaId = await model.findScreenCinemaId(payload.screenId);
        if (targetCinemaId !== null && !cinemaIds.includes(targetCinemaId)) {
          throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên');
        }
      }

      const created = await runShowtimeWrite(() => model.createShowtime(payload));
      res.location(`/api/v1/showtimes/${created.id}`).status(201).json({ data: created });
    },

    async updateShowtime(req, res) {
      const { id } = req.validatedParams;
      const payload = req.validatedBody;

      if (req.user.role === ROLES.MANAGER) {
        const cinemaIds = req.user.cinemaIds || [];
        const scope = await model.findShowtimeScope(id);
        if (!scope || !cinemaIds.includes(scope.cinemaId)) {
          throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên');
        }
        if (payload.screenId) {
          const targetCinemaId = await model.findScreenCinemaId(payload.screenId);
          if (targetCinemaId !== null && !cinemaIds.includes(targetCinemaId)) {
            throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên');
          }
        }
      }

      const updated = await runShowtimeWrite(() => model.updateShowtime(id, payload));
      res.json({ data: updated });
    },

    async updateShowtimeStatus(req, res) {
      const { id } = req.validatedParams;
      const { status } = req.validatedBody;

      if (req.user.role === ROLES.MANAGER) {
        const cinemaIds = req.user.cinemaIds || [];
        const scope = await model.findShowtimeScope(id);
        if (!scope || !cinemaIds.includes(scope.cinemaId)) {
          throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên');
        }
      }

      const updated = await runShowtimeWrite(() => model.updateShowtimeStatus(id, status));
      res.json({ data: updated });
    },
  };
}
