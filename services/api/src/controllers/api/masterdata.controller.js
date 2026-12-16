import { AppError } from '../../middlewares/errorHandler.js';

const DUPLICATE_MESSAGES = {
  SLUG_EXISTS: 'Slug đã tồn tại',
  NAME_EXISTS: 'Tên phòng chiếu đã tồn tại',
  SEAT_EXISTS: 'Ghế đã tồn tại trong phòng chiếu',
};

async function writeMasterData(action, { duplicateCode, isScreenCreate = false } = {}) {
  try {
    return await action();
  } catch (error) {
    if (error.code === '23505') {
      throw new AppError(
        409,
        duplicateCode,
        DUPLICATE_MESSAGES[duplicateCode] || 'Dữ liệu đã tồn tại',
      );
    }
    if (error.code === '23503') {
      if (isScreenCreate) {
        throw new AppError(400, 'INVALID_CINEMA', 'Cụm rạp không tồn tại');
      }
      throw new AppError(
        409,
        'RESOURCE_IN_USE',
        'Dữ liệu đang được tham chiếu, không thể thực hiện thao tác',
      );
    }
    if (error.code === '22001' || error.code === '23514') {
      throw new AppError(400, 'INVALID_MASTER_DATA', 'Dữ liệu danh mục rạp/phòng không hợp lệ');
    }
    throw error;
  }
}

function listResponse(result, { page, pageSize }) {
  return {
    data: result.data,
    pagination: {
      page,
      pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / pageSize),
    },
  };
}

export function createMasterDataController(model) {
  return {
    async listCinemas(req, res) {
      res.json(listResponse(await model.listCinemas(req.validatedQuery), req.validatedQuery));
    },

    async getCinema(req, res) {
      const cinema = await model.findCinemaById(req.validatedParams.id);
      if (!cinema) throw new AppError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
      res.json({ data: cinema });
    },

    async createCinema(req, res) {
      const cinema = await writeMasterData(() => model.createCinema(req.validatedBody), {
        duplicateCode: 'SLUG_EXISTS',
      });
      res.location(`/api/v1/cinemas/${cinema.id}`).status(201).json({ data: cinema });
    },

    async updateCinema(req, res) {
      const cinema = await writeMasterData(
        () => model.updateCinema(req.validatedParams.id, req.validatedBody),
        { duplicateCode: 'SLUG_EXISTS' },
      );
      if (!cinema) throw new AppError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
      res.json({ data: cinema });
    },

    async deleteCinema(req, res) {
      const deleted = await writeMasterData(() => model.deleteCinema(req.validatedParams.id));
      if (!deleted) throw new AppError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
      res.status(204).end();
    },

    async listScreens(req, res) {
      res.json(listResponse(await model.listScreens(req.validatedQuery), req.validatedQuery));
    },

    async getScreen(req, res) {
      const screen = await model.findScreenById(req.validatedParams.id);
      if (!screen) throw new AppError(404, 'SCREEN_NOT_FOUND', 'Không tìm thấy phòng chiếu');
      res.json({ data: screen });
    },

    async createScreen(req, res) {
      const screen = await writeMasterData(() => model.createScreen(req.validatedBody), {
        duplicateCode: 'NAME_EXISTS',
        isScreenCreate: true,
      });
      res.location(`/api/v1/screens/${screen.id}`).status(201).json({ data: screen });
    },

    async updateScreen(req, res) {
      const screen = await writeMasterData(
        () => model.updateScreen(req.validatedParams.id, req.validatedBody),
        { duplicateCode: 'NAME_EXISTS' },
      );
      if (!screen) throw new AppError(404, 'SCREEN_NOT_FOUND', 'Không tìm thấy phòng chiếu');
      res.json({ data: screen });
    },

    async deleteScreen(req, res) {
      const deleted = await writeMasterData(() => model.deleteScreen(req.validatedParams.id));
      if (!deleted) throw new AppError(404, 'SCREEN_NOT_FOUND', 'Không tìm thấy phòng chiếu');
      res.status(204).end();
    },

    async listSeats(req, res) {
      const screen = await model.findScreenById(req.validatedParams.id);
      if (!screen) throw new AppError(404, 'SCREEN_NOT_FOUND', 'Không tìm thấy phòng chiếu');
      const data = await model.listSeatsByScreen(screen.id);
      res.json({ data });
    },

    async createSeats(req, res) {
      const screen = await model.findScreenById(req.validatedParams.id);
      if (!screen) throw new AppError(404, 'SCREEN_NOT_FOUND', 'Không tìm thấy phòng chiếu');
      const data = await writeMasterData(
        () => model.createSeats(screen.id, req.validatedBody.rows),
        { duplicateCode: 'SEAT_EXISTS' },
      );
      res.location(`/api/v1/screens/${screen.id}/seats`).status(201).json({ data });
    },

    async updateSeat(req, res) {
      const seat = await writeMasterData(() =>
        model.updateSeat(req.validatedParams.id, req.validatedBody),
      );
      if (!seat) throw new AppError(404, 'SEAT_NOT_FOUND', 'Không tìm thấy ghế');
      res.json({ data: seat });
    },

    async deleteSeat(req, res) {
      const deleted = await writeMasterData(() => model.deleteSeat(req.validatedParams.id));
      if (!deleted) throw new AppError(404, 'SEAT_NOT_FOUND', 'Không tìm thấy ghế');
      res.status(204).end();
    },
  };
}
