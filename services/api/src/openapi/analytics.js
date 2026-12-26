import { z } from 'zod';

export function registerAnalyticsPaths(registry) {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/analytics/dashboard',
    operationId: 'getAdminAnalyticsDashboard',
    summary: 'Thống kê doanh thu, lượt đặt, vé và tỉ lệ lấp đầy',
    tags: ['Admin Analytics'],
    security: [{ bearerAuth: [] }],
    request: {
      query: z.object({
        from: z.iso.datetime({ offset: true }),
        to: z.iso.datetime({ offset: true }),
      }),
    },
    responses: {
      200: {
        description: 'Thống kê theo ngày, phim và cụm rạp',
        content: {
          'application/json': {
            schema: z.object({
              data: z.object({
                totals: z.object({ revenue: z.number(), bookings: z.number(), tickets: z.number(), capacity: z.number(), occupancyRate: z.number() }),
                daily: z.array(z.object({ date: z.string(), revenue: z.number(), bookings: z.number(), tickets: z.number(), capacity: z.number(), occupancyRate: z.number() })),
                movies: z.array(z.object({ id: z.string(), label: z.string(), revenue: z.number(), bookings: z.number(), tickets: z.number(), capacity: z.number(), occupancyRate: z.number() })),
                cinemas: z.array(z.object({ id: z.string(), label: z.string(), revenue: z.number(), bookings: z.number(), tickets: z.number(), capacity: z.number(), occupancyRate: z.number() })),
              }),
            }),
          },
        },
      },
      400: { description: 'Tham số truy vấn from/to không hợp lệ hoặc thiếu' },
      401: { description: 'Chưa xác thực' },
      403: { description: 'Không có quyền xem dashboard' },
      422: { description: 'Khoảng thời gian không hợp lệ' },
    },
  });
}
