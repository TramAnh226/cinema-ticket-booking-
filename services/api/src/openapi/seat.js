import { z } from 'zod';
import { seatStatusParamsSchema } from '@cinema/shared';

export function registerSeatPaths(registry) {
  const seat = registry.register(
    'SeatStatus',
    z.object({
      id: z.string().uuid(),
      rowLabel: z.string(),
      colNumber: z.number(),
      seatType: z.enum(['normal', 'vip', 'couple']),
      status: z.enum(['available', 'held', 'booked']),
      expiresAt: z.string().datetime().nullable(),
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
      429: { description: 'Vượt giới hạn tần suất tải sơ đồ ghế' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });
}
