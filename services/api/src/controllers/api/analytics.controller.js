import { AppError } from '../../middlewares/errorHandler.js';

export function createAnalyticsController({ analyticsModel }) {
  return {
    async dashboard(req, res) {
      const { from, to } = req.validatedQuery;
      if (new Date(to) <= new Date(from)) {
        throw new AppError(422, 'INVALID_DATE_RANGE', 'Ngày kết thúc phải sau ngày bắt đầu');
      }
      const cinemaIds = req.user.role === 'admin' ? null : req.user.cinemaIds || [];
      const data = await analyticsModel.getDashboard({ from, to, cinemaIds });
      res.set('Cache-Control', 'no-store').json({ data });
    },
  };
}
