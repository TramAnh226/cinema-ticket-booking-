import { AppError } from '../../middlewares/errorHandler.js';

export function createShowtimeController(model) {
  return {
    async listShowtimes(req, res) {
      const showtimes = await model.listShowtimes(req.validatedQuery);

      res.json({
        data: showtimes,
      });
    },

    async getShowtimeById(req, res) {
      const showtime = await model.getShowtimeById(
        req.validatedParams.id,
      );

      if (!showtime) {
        throw new AppError(
          404,
          'SHOWTIME_NOT_FOUND',
          'Không tìm thấy suất chiếu',
        );
      }

      res.json({
        data: showtime,
      });
    },
  };
}