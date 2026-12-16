import { AppError } from '../../middlewares/errorHandler.js';

export function createSeatController(model) {
  return {
    async listSeatStatuses(req, res) {
      const seats = await model.getSeatStatuses(req.params.showtimeId);

      if (seats === null) {
        throw new AppError(
          404,
          'SHOWTIME_NOT_FOUND',
          'Suất chiếu không tồn tại',
        );
      }

      res.json({
        data: seats,
      });
    },
  };
}
