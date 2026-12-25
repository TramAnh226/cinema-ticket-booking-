
import { z } from 'zod';
import {
  createShowtimeSchema,
  manageShowtimeListQuerySchema,
  SHOWTIME_STATUSES,
  showtimeDetailParamsSchema,
  showtimeListQuerySchema,
  updateShowtimeSchema,
  updateShowtimeStatusSchema,
} from '@cinema/shared';

const apiErrorResponse = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string(),
  }),
});

function errorResponse(description) {
  return {
    description,
    content: {
      'application/json': {
        schema: apiErrorResponse,
      },
    },
  };
}

export function registerShowtimePaths(registry) {
  const showtime = registry.register(
    'Showtime',
    z.object({
      id: z.string().uuid(),
      format: z.enum(['2D', '3D', 'IMAX']),
      startsAt: z.string(),
      endsAt: z.string(),
      status: z.enum(Object.values(SHOWTIME_STATUSES)),
      movieId: z.string().uuid(),
      movieTitle: z.string(),
      movieSlug: z.string(),
      posterUrl: z.string().nullable(),
      durationMinutes: z.number(),
      ageRating: z.string().nullable(),
      cinemaId: z.string().uuid(),
      cinemaName: z.string(),
      cinemaAddress: z.string(),
      cinemaCity: z.string(),
      screenId: z.string().uuid(),
      screenName: z.string(),
    }),
  );

  const showtimeDetail = registry.register(
    'ShowtimeDetail',
    z.object({
      id: z.string().uuid(),
      movieId: z.string().uuid(),
      movieTitle: z.string(),
      posterUrl: z.string().nullable(),
      cinemaId: z.string().uuid(),
      cinemaName: z.string(),
      screenId: z.string().uuid(),
      screenName: z.string(),
      startsAt: z.string().datetime(),
      endsAt: z.string().datetime(),
      format: z.enum(['2D', '3D', 'IMAX']),
      status: z.enum(['scheduled', 'on_sale', 'started', 'completed']),
      pricing: z.object({
        basePrice: z.number(),
        formatSurcharge: z.number(),
        vipMultiplier: z.number(),
        coupleMultiplier: z.number(),
      }).nullable(),
    }),
  );

  const showtimePagination = registry.register(
    'ShowtimePagination',
    z.object({
      page: z.number().int().min(1),
      pageSize: z.number().int().min(1).max(100),
      total: z.number().int().min(0),
      totalPages: z.number().int().min(0),
    }),
  );

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes',
    operationId: 'listShowtimes',
    summary: 'Danh sách suất chiếu sắp tới theo phim, rạp, ngày, định dạng và khung giờ (có phân trang)',
    tags: ['Showtime'],
    security: [],
    request: {
      query: showtimeListQuerySchema,
    },
    responses: {
      200: {
        description: 'Lấy danh sách suất chiếu thành công',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(showtime),
              pagination: showtimePagination,
            }),
          },
        },
      },
      400: errorResponse('Tham số truy vấn không hợp lệ'),
      429: errorResponse('Vượt giới hạn yêu cầu'),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{id}',
    operationId: 'getShowtimeById',
    summary: 'Chi tiết suất chiếu công khai (ẩn suất scheduled) và bảng giá',
    tags: ['Showtime'],
    security: [],
    request: {
      params: showtimeDetailParamsSchema,
    },
    responses: {
      200: {
        description: 'Lấy chi tiết suất chiếu thành công',
        content: {
          'application/json': {
            schema: z.object({
              data: showtimeDetail,
            }),
          },
        },
      },
      400: errorResponse('ID suất chiếu không hợp lệ'),
      404: errorResponse('Không tìm thấy suất chiếu'),
      429: errorResponse('Vượt giới hạn yêu cầu'),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  const showtimeOpsItem = registry.register(
    'ShowtimeOpsItem',
    z.object({
      id: z.string().uuid(),
      movieId: z.string().uuid(),
      movieTitle: z.string().optional(),
      cinemaId: z.string().uuid(),
      cinemaName: z.string().optional(),
      screenId: z.string().uuid(),
      screenName: z.string().optional(),
      format: z.enum(['2D', '3D', 'IMAX']),
      startsAt: z.string().datetime(),
      endsAt: z.string().datetime(),
      status: z.enum(['scheduled', 'on_sale', 'started', 'completed']),
    }),
  );

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/showtimes',
    operationId: 'listAdminShowtimes',
    summary: 'Danh sách suất chiếu cho Admin và Manager (đủ 4 trạng thái)',
    tags: ['Showtime'],
    security: [{ bearerAuth: [] }],
    request: { query: manageShowtimeListQuerySchema },
    responses: {
      200: {
        description: 'Lấy danh sách suất chiếu vận hành thành công',
        content: { 'application/json': { schema: z.object({ data: z.array(showtimeOpsItem) }) } },
      },
      400: errorResponse('Tham số truy vấn không hợp lệ'),
      401: errorResponse('Chưa xác thực hoặc token không hợp lệ'),
      403: errorResponse('Chỉ Admin hoặc Manager được truy cập'),
      404: errorResponse('Cụm rạp ngoài phạm vi quản lý'),
      429: errorResponse('Vượt giới hạn yêu cầu'),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/showtimes',
    operationId: 'createShowtime',
    summary: 'Tạo suất chiếu mới ở trạng thái scheduled — Admin/Manager',
    tags: ['Showtime'],
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: createShowtimeSchema } },
      },
    },
    responses: {
      201: {
        description: 'Tạo suất chiếu thành công',
        headers: {
          Location: { description: 'Đường dẫn suất chiếu vừa tạo', schema: { type: 'string' } },
        },
        content: { 'application/json': { schema: z.object({ data: showtimeOpsItem }) } },
      },
      400: errorResponse('JSON không đúng cú pháp'),
      401: errorResponse('Chưa xác thực hoặc token không hợp lệ'),
      403: errorResponse('Chỉ Admin hoặc Manager được tạo suất chiếu'),
      404: errorResponse('Không tìm thấy phim, phòng chiếu hoặc ngoài phạm vi quản lý'),
      409: errorResponse(
        'Khung giờ bị trùng với suất chiếu khác cùng phòng hoặc phim đã ngừng chiếu (MOVIE_ENDED)',
      ),
      422: errorResponse('Dữ liệu đầu vào sai schema hoặc thời lượng suất chiếu ngắn hơn thời lượng phim'),
      429: errorResponse('Vượt giới hạn yêu cầu'),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/showtimes/{id}',
    operationId: 'updateShowtime',
    summary: 'Cập nhật suất chiếu ở trạng thái scheduled — Admin/Manager',
    tags: ['Showtime'],
    security: [{ bearerAuth: [] }],
    request: {
      params: showtimeDetailParamsSchema,
      body: {
        required: true,
        content: { 'application/json': { schema: updateShowtimeSchema } },
      },
    },
    responses: {
      200: {
        description: 'Cập nhật suất chiếu thành công',
        content: { 'application/json': { schema: z.object({ data: showtimeOpsItem }) } },
      },
      400: errorResponse('Tham số hoặc JSON không hợp lệ'),
      401: errorResponse('Chưa xác thực hoặc token không hợp lệ'),
      403: errorResponse('Chỉ Admin hoặc Manager được cập nhật suất chiếu'),
      404: errorResponse('Không tìm thấy suất chiếu hoặc ngoài phạm vi quản lý'),
      409: errorResponse(
        'Suất chiếu không còn scheduled, trùng khung giờ hoặc phim đã ngừng chiếu (MOVIE_ENDED)',
      ),
      422: errorResponse(
        'Dữ liệu đầu vào sai schema, thời gian kết thúc không sau thời gian bắt đầu hoặc thời lượng suất chiếu ngắn hơn thời lượng phim',
      ),
      429: errorResponse('Vượt giới hạn yêu cầu'),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/showtimes/{id}/status',
    operationId: 'updateShowtimeStatus',
    summary: 'Chuyển trạng thái suất chiếu theo chuỗi scheduled -> on_sale -> started -> completed',
    tags: ['Showtime'],
    security: [{ bearerAuth: [] }],
    request: {
      params: showtimeDetailParamsSchema,
      body: {
        required: true,
        content: { 'application/json': { schema: updateShowtimeStatusSchema } },
      },
    },
    responses: {
      200: {
        description: 'Cập nhật trạng thái suất chiếu thành công',
        content: { 'application/json': { schema: z.object({ data: showtimeOpsItem }) } },
      },
      400: errorResponse('Tham số hoặc JSON không hợp lệ'),
      401: errorResponse('Chưa xác thực hoặc token không hợp lệ'),
      403: errorResponse('Chỉ Admin hoặc Manager được chuyển trạng thái suất chiếu'),
      404: errorResponse('Không tìm thấy suất chiếu hoặc ngoài phạm vi quản lý'),
      409: errorResponse('Chuyển trạng thái không hợp lệ hoặc phim đã ngừng chiếu (MOVIE_ENDED)'),
      422: errorResponse('Dữ liệu đầu vào sai schema'),
      429: errorResponse('Vượt giới hạn yêu cầu'),
      500: errorResponse('Lỗi hệ thống; không trả chi tiết SQL'),
    },
  });
}
