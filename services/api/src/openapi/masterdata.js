import { z } from 'zod';
import {
  catalogIdParamsSchema,
  catalogPaginationSchema,
  cinemaListQuerySchema,
  cinemaResponseSchema,
  createCinemaSchema,
  createScreenSchema,
  screenListQuerySchema,
  screenResponseSchema,
  updateCinemaSchema,
  updateScreenSchema,
} from '@cinema/shared';

export function registerMasterDataPaths(registry) {
  const cinema = registry.register('MasterDataCinema', cinemaResponseSchema);
  const screen = registry.register('MasterDataScreen', screenResponseSchema);
  const pagination = registry.register('MasterDataPagination', catalogPaginationSchema);

  const readPaths = [
    [
      '/cinemas',
      'listCinemas',
      'Danh sách cụm rạp có phân trang và lọc theo thành phố/trạng thái',
      { query: cinemaListQuerySchema },
      z.object({ data: z.array(cinema), pagination }),
      false,
    ],
    [
      '/cinemas/{id}',
      'getCinema',
      'Chi tiết cụm rạp theo ID',
      { params: catalogIdParamsSchema },
      z.object({ data: cinema }),
      true,
    ],
    [
      '/screens',
      'listScreens',
      'Danh sách phòng chiếu có phân trang và lọc theo cụm rạp/trạng thái',
      { query: screenListQuerySchema },
      z.object({ data: z.array(screen), pagination }),
      false,
    ],
    [
      '/screens/{id}',
      'getScreen',
      'Chi tiết phòng chiếu theo ID',
      { params: catalogIdParamsSchema },
      z.object({ data: screen }),
      true,
    ],
  ];

  for (const [path, operationId, summary, request, schema, hasNotFound] of readPaths) {
    registry.registerPath({
      method: 'get',
      path: `/api/v1${path}`,
      operationId,
      summary,
      tags: ['MasterData'],
      security: [],
      request,
      responses: {
        200: { description: 'Thành công', content: { 'application/json': { schema } } },
        400: { description: 'Tham số không hợp lệ' },
        ...(hasNotFound ? { 404: { description: 'Không tìm thấy tài nguyên' } } : {}),
        429: { description: 'Vượt giới hạn yêu cầu' },
        500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
      },
    });
  }

  for (const [resource, label, singularName, responseSchema, createSchema, updateSchema] of [
    ['cinemas', 'cụm rạp', 'Cinema', cinema, createCinemaSchema, updateCinemaSchema],
    ['screens', 'phòng chiếu', 'Screen', screen, createScreenSchema, updateScreenSchema],
  ]) {
    for (const method of ['post', 'patch', 'delete']) {
      const isCreate = method === 'post';
      const isDelete = method === 'delete';
      const request = {
        ...(!isCreate ? { params: catalogIdParamsSchema } : {}),
        ...(!isDelete
          ? {
              body: {
                required: true,
                content: { 'application/json': { schema: isCreate ? createSchema : updateSchema } },
              },
            }
          : {}),
      };

      registry.registerPath({
        method,
        path: `/api/v1/${resource}${isCreate ? '' : '/{id}'}`,
        operationId: `${method}${singularName}`,
        tags: ['MasterData'],
        security: [{ bearerAuth: [] }],
        summary: `${isCreate ? 'Tạo' : isDelete ? 'Xóa' : 'Cập nhật'} ${label} — chỉ Admin`,
        request,
        responses: {
          [isCreate ? 201 : isDelete ? 204 : 200]: {
            description: 'Thành công',
            ...(isCreate
              ? {
                  headers: {
                    Location: {
                      description: 'Đường dẫn tài nguyên vừa tạo',
                      schema: { type: 'string' },
                    },
                  },
                }
              : {}),
            ...(!isDelete
              ? { content: { 'application/json': { schema: z.object({ data: responseSchema }) } } }
              : {}),
          },
          400: {
            description: isCreate
              ? resource === 'screens'
                ? 'JSON sai cú pháp hoặc dữ liệu không hợp lệ (INVALID_CINEMA, INVALID_MASTER_DATA)'
                : 'JSON sai cú pháp hoặc dữ liệu không hợp lệ (INVALID_MASTER_DATA)'
              : 'Tham số đường dẫn, JSON sai cú pháp hoặc dữ liệu không hợp lệ (INVALID_MASTER_DATA)',
          },
          401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
          403: { description: 'Chỉ Admin được thay đổi dữ liệu gốc' },
          ...(!isCreate ? { 404: { description: 'Không tìm thấy tài nguyên' } } : {}),
          409: { description: 'Dữ liệu trùng hoặc đang được tham chiếu' },
          ...(!isDelete ? { 422: { description: 'Dữ liệu đầu vào sai schema' } } : {}),
          429: { description: 'Vượt giới hạn yêu cầu' },
          500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
        },
      });
    }
  }
}
