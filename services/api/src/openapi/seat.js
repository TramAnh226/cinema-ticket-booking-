import { z } from 'zod';
import { seatStatusParamsSchema } from '@cinema/shared';

export function registerSeatPaths(registry) {
  const seat = registry.register(
    'SeatStatus',
    z.object({
      id: z.string().uuid(),
      row_label: z.string(),
      col_number: z.number(),
      seat_type: z.enum(['normal', 'vip', 'couple']),
      status: z.enum(['available', 'held', 'booked']),
      expires_at: z.string().datetime().nullable(),
    }),
  );

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{showtimeId}/seats',
    operationId: 'getShowtimeSeatStatuses',
    summary: 'Lấy sơ đồ ghế và trạng thái ghế theo suất chiếu',
    tags: ['Seat'],
    security: [],
    request: {
      params: seatStatusParamsSchema,
    },
    responses: {
      200: {
        description: 'Lấy trạng thái ghế thành công',
        content: {
          'application/json': {
            schema: z.object({
              data: z.array(seat),
            }),
          },
        },
      },
      400: { description: 'Showtime ID không hợp lệ' },
      404: { description: 'Không tìm thấy suất chiếu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });
}
