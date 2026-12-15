
import { z } from 'zod';
import {
  showtimeDetailParamsSchema,
  showtimeListQuerySchema,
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
      status: z.string(),
      movieId: z.string().uuid(),
      movieTitle: z.string(),
      movieSlug: z.string(),
      posterUrl: z.string().nullable(),
      durationMinutes: z.number(),
      ageRating: z.string(),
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

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes',
    operationId: 'listShowtimes',
    summary: 'Danh sách suất chiếu theo rạp, ngày, định dạng và khung giờ',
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
    summary: 'Chi tiết suất chiếu và bảng giá',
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
}
