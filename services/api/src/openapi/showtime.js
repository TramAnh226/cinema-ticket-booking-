import { z } from 'zod';
import { showtimeListQuerySchema } from '@cinema/shared';

export function registerShowtimePaths(registry) {
  const showtime = registry.register(
    'Showtime',
    z.object({
      id: z.string().uuid(),
      format: z.enum(['2D', '3D', 'IMAX']),
      starts_at: z.string(),
      ends_at: z.string(),
      status: z.string(),
      movie_id: z.string().uuid(),
      movie_title: z.string(),
      movie_slug: z.string(),
      poster_url: z.string().nullable(),
      duration_minutes: z.number(),
      age_rating: z.string(),
      cinema_id: z.string().uuid(),
      cinema_name: z.string(),
      cinema_address: z.string(),
      cinema_city: z.string(),
      screen_id: z.string().uuid(),
      screen_name: z.string(),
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
      400: { description: 'Tham số truy vấn không hợp lệ' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });
}
