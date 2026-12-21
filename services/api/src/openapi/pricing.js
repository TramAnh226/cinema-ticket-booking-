import { z } from 'zod';
import {
  catalogIdParamsSchema,
  catalogPaginationSchema,
  comboListQuerySchema,
  comboResponseSchema,
  createComboSchema,
  createPricingRuleSchema,
  pricingRuleResponseSchema,
  updateComboSchema,
  updatePricingRuleSchema,
} from '@cinema/shared';

export function registerPricingPaths(registry) {
  const pricingRule = registry.register('PricingRuleItem', pricingRuleResponseSchema);
  const combo = registry.register('ComboItem', comboResponseSchema);
  const comboPagination = registry.register('ComboPagination', catalogPaginationSchema);

  registry.registerPath({
    method: 'get',
    path: '/api/v1/pricing-rules',
    operationId: 'listPricingRules',
    tags: ['PricingRules'],
    summary: 'Danh sách quy tắc giá vé sắp theo định dạng và loại ngày',
    security: [],
    responses: {
      200: {
        description: 'Thành công',
        content: { 'application/json': { schema: z.object({ data: z.array(pricingRule) }) } },
      },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/pricing-rules',
    operationId: 'createPricingRule',
    tags: ['PricingRules'],
    summary: 'Tạo quy tắc giá vé — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: createPricingRuleSchema } },
      },
    },
    responses: {
      201: {
        description: 'Tạo thành công',
        headers: {
          Location: { description: 'Đường dẫn quy tắc giá vừa tạo', schema: { type: 'string' } },
        },
        content: { 'application/json': { schema: z.object({ data: pricingRule }) } },
      },
      400: { description: 'JSON không đúng cú pháp' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi quy tắc giá' },
      409: { description: 'Quy tắc giá cho định dạng và loại ngày này đã tồn tại' },
      422: { description: 'Dữ liệu đầu vào sai schema' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/pricing-rules/{id}',
    operationId: 'patchPricingRule',
    tags: ['PricingRules'],
    summary: 'Cập nhật quy tắc giá vé — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: {
      params: catalogIdParamsSchema,
      body: {
        required: true,
        content: { 'application/json': { schema: updatePricingRuleSchema } },
      },
    },
    responses: {
      200: {
        description: 'Thành công',
        content: { 'application/json': { schema: z.object({ data: pricingRule }) } },
      },
      400: { description: 'Tham số hoặc JSON không hợp lệ' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi quy tắc giá' },
      404: { description: 'Không tìm thấy quy tắc giá' },
      422: { description: 'Dữ liệu đầu vào sai schema' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/pricing-rules/{id}',
    operationId: 'deletePricingRule',
    tags: ['PricingRules'],
    summary: 'Xóa quy tắc giá vé — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: { params: catalogIdParamsSchema },
    responses: {
      204: { description: 'Xóa thành công' },
      400: { description: 'Tham số đường dẫn không hợp lệ' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi quy tắc giá' },
      404: { description: 'Không tìm thấy quy tắc giá' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/combos',
    operationId: 'listCombos',
    tags: ['Combos'],
    summary: 'Danh sách combo bắp nước có phân trang và lọc theo trạng thái',
    security: [],
    request: { query: comboListQuerySchema },
    responses: {
      200: {
        description: 'Thành công',
        content: {
          'application/json': {
            schema: z.object({ data: z.array(combo), pagination: comboPagination }),
          },
        },
      },
      400: { description: 'Tham số truy vấn không hợp lệ' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/combos/{id}',
    operationId: 'getCombo',
    tags: ['Combos'],
    summary: 'Chi tiết combo theo ID',
    security: [],
    request: { params: catalogIdParamsSchema },
    responses: {
      200: {
        description: 'Thành công',
        content: { 'application/json': { schema: z.object({ data: combo }) } },
      },
      400: { description: 'Tham số đường dẫn không hợp lệ' },
      404: { description: 'Không tìm thấy combo' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/combos',
    operationId: 'createCombo',
    tags: ['Combos'],
    summary: 'Tạo combo bắp nước — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: createComboSchema } },
      },
    },
    responses: {
      201: {
        description: 'Tạo thành công',
        headers: {
          Location: { description: 'Đường dẫn combo vừa tạo', schema: { type: 'string' } },
        },
        content: { 'application/json': { schema: z.object({ data: combo }) } },
      },
      400: { description: 'JSON không đúng cú pháp' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi combo' },
      409: { description: 'Slug đã tồn tại' },
      422: { description: 'Dữ liệu đầu vào sai schema' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/combos/{id}',
    operationId: 'patchCombo',
    tags: ['Combos'],
    summary: 'Cập nhật combo bắp nước — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: {
      params: catalogIdParamsSchema,
      body: {
        required: true,
        content: { 'application/json': { schema: updateComboSchema } },
      },
    },
    responses: {
      200: {
        description: 'Thành công',
        content: { 'application/json': { schema: z.object({ data: combo }) } },
      },
      400: { description: 'Tham số hoặc JSON không hợp lệ' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi combo' },
      404: { description: 'Không tìm thấy combo' },
      409: { description: 'Slug đã tồn tại' },
      422: { description: 'Dữ liệu đầu vào sai schema' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/combos/{id}',
    operationId: 'deleteCombo',
    tags: ['Combos'],
    summary: 'Xóa combo bắp nước — chỉ Admin',
    security: [{ bearerAuth: [] }],
    request: { params: catalogIdParamsSchema },
    responses: {
      204: { description: 'Xóa thành công' },
      400: { description: 'Tham số đường dẫn không hợp lệ' },
      401: { description: 'Chưa xác thực hoặc token không hợp lệ' },
      403: { description: 'Chỉ Admin được thay đổi combo' },
      404: { description: 'Không tìm thấy combo' },
      409: { description: 'Combo đang được tham chiếu, không thể xóa (RESOURCE_IN_USE)' },
      429: { description: 'Vượt giới hạn yêu cầu' },
      500: { description: 'Lỗi hệ thống; không trả chi tiết SQL' },
    },
  });
}
