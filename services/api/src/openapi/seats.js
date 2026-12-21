import { z } from 'zod';
import {
  catalogIdParamsSchema,
  createSeatsSchema,
  seatResponseSchema,
  updateSeatSchema,
} from '@cinema/shared';

export function registerSeatPaths(registry) {
  const seatItem = registry.register('SeatItem', seatResponseSchema);

  registry.registerPath({
    method: 'get',
    path: '/api/v1/screens/{id}/seats',
    operationId: 'listScreenSeats',
    tags: ['Seats'],
    summary: 'Danh sách ghế của phòng chiếu sắp theo hàng và cột',
    security: [],
    request: { params: catalogIdParamsSchema },
    responses: {
      200: {
        description: 'Thành công',
        content: { 'application/json': { schema: z.object({ data: z.array(seatItem) }) } },
      },
      400: { description: 'Tham số đường dẫn không hợp lệ' },
      404: { description: 'Không tìm thấy phòng chiếu' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/screens/{id}/seats',
    operationId: 'createScreenSeats',
    tags: ['Seats'],
    summary: 'Tạo hàng loạt ghế cho phòng chiếu — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: {
      params: catalogIdParamsSchema,
      body: {
        required: true,
        content: { 'application/json': { schema: createSeatsSchema } },
      },
    },
    responses: {
      201: {
        description: 'Tạo danh sách ghế thành công',
        headers: {
          Location: {
            description: 'Đường dẫn danh sách ghế của phòng chiếu',
            schema: { type: 'string' },
          },
        },
        content: { 'application/json': { schema: z.object({ data: z.array(seatItem) }) } },
      },
      400: { description: 'Tham số hoặc JSON không hợp lệ' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi sơ đồ ghế' },
      404: { description: 'Không tìm thấy phòng chiếu' },
      409: { description: 'Ghế đã tồn tại trong phòng chiếu' },
      422: { description: 'Dữ liệu đầu vào sai schema' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/seats/{id}',
    operationId: 'patchSeat',
    tags: ['Seats'],
    summary: 'Cập nhật loại ghế hoặc trạng thái hoạt động — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: {
      params: catalogIdParamsSchema,
      body: {
        required: true,
        content: { 'application/json': { schema: updateSeatSchema } },
      },
    },
    responses: {
      200: {
        description: 'Thành công',
        content: { 'application/json': { schema: z.object({ data: seatItem }) } },
      },
      400: { description: 'Tham số hoặc JSON không hợp lệ' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi sơ đồ ghế' },
      404: { description: 'Không tìm thấy ghế' },
      422: { description: 'Dữ liệu đầu vào sai schema' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/seats/{id}',
    operationId: 'deleteSeat',
    tags: ['Seats'],
    summary: 'Xóa một ghế — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: { params: catalogIdParamsSchema },
    responses: {
      204: { description: 'Xóa thành công' },
      400: { description: 'Tham số đường dẫn không hợp lệ' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi sơ đồ ghế' },
      404: { description: 'Không tìm thấy ghế' },
      409: { description: 'Ghế đang được tham chiếu, không thể xóa (RESOURCE_IN_USE)' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });
}
