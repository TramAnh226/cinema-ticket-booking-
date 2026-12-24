import { z } from 'zod';
import { createSeatHoldSchema, seatHoldIdParamsSchema } from '@cinema/shared';

const basePath = '/api/v1/seat-holds';
const ownerAuth = [{ bearerAuth: [] }, { guestToken: [] }];
const noStore = {
  'Cache-Control': { required: true, schema: { type: 'string', const: 'no-store' } },
};
const json = (schema) => ({ 'application/json': { schema } });

export function registerSeatHoldPaths(registry) {
  registry.registerComponent('securitySchemes', 'guestToken', {
    type: 'apiKey',
    in: 'header',
    name: 'X-Guest-Token',
    description: 'Dùng data.guestToken từ POST /api/v1/guest-sessions. Chỉ giữ token trong bộ nhớ.',
  });

  // Zod refine checks duplicates after UUID normalization. Document that constraint explicitly.
  const seatIds = createSeatHoldSchema.shape.seatIds.openapi({
    uniqueItems: true,
    description: 'Các UUID phải khác nhau sau khi chuyển sang chữ thường.',
  });
  const input = registry.register(
    'CreateSeatHoldRequest',
    createSeatHoldSchema.extend({ seatIds }),
  );
  const hold = registry.register(
    'SeatHold',
    z.object({
      holdId: z.uuid(),
      showtimeId: z.uuid(),
      seatIds: seatIds.openapi({ description: 'Ghế theo thứ tự hàng và cột.' }),
      expiresAt: z.iso.datetime(),
    }),
  );
  const result = registry.register('SeatHoldResponse', z.object({ data: hold }));
  const error = registry.register(
    'SeatHoldError',
    z.object({
      error: z.object({
        code: z.string(),
        message: z.string(),
        details: z
          .object({
            fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
            formErrors: z.array(z.string()).optional(),
            holdId: z.uuid().optional(),
            expiresAt: z.iso.datetime().optional(),
            row: z.string().optional(),
            orphanCol: z.number().int().optional(),
          })
          .optional(),
        requestId: z.string(),
      }),
    }),
  );
  const failure = (description) => ({ description, content: json(error) });
  const commonErrors = {
    401: failure('UNAUTHORIZED, INVALID_TOKEN, GUEST_TOKEN_INVALID hoặc GUEST_TOKEN_EXPIRED.'),
    403: failure('FORBIDDEN khi JWT không thuộc Customer. CORS_FORBIDDEN nếu origin bị từ chối.'),
    429: {
      ...failure('RATE_LIMITED. Chờ trước khi thử lại.'),
      headers: {
        'Retry-After': {
          required: true,
          description: 'Số giây cần chờ',
          schema: { type: 'integer', minimum: 1 },
        },
      },
    },
    500: failure('INTERNAL_SERVER_ERROR.'),
  };
  const holdErrors = {
    ...commonErrors,
    400: failure('VALIDATION_ERROR khi id không phải UUID.'),
    404: failure('HOLD_NOT_FOUND. Lượt giữ không tồn tại, sai chủ, đã nhả hoặc đã dùng để đặt vé.'),
  };

  registry.registerPath({
    method: 'post',
    path: basePath,
    operationId: 'createSeatHold',
    tags: ['Seat Hold'],
    summary: 'Giữ toàn bộ nhóm ghế trong 10 phút',
    description:
      'Mỗi chủ chỉ có một lượt còn hiệu lực. JWT được ưu tiên. Guest cần còn ít nhất 10 phút để tạo mới. Token còn hạn vẫn có thể nhận lại kết quả cũ. Mặc định 10 yêu cầu/phút theo IP và theo chủ.',
    security: ownerAuth,
    request: {
      headers: z.object({
        'Idempotency-Key': z.uuid().openapi({
          description:
            'UUID mới cho mỗi thao tác. Trong 24 giờ, thử lại với cùng chủ, khóa và body, kể cả thứ tự seatIds. Phát lại kết quả không gia hạn hay khôi phục ghế.',
        }),
      }),
      body: { required: true, content: json(input) },
    },
    responses: {
      201: {
        description: 'Đã giữ toàn bộ ghế hoặc trả lại kết quả đã lưu.',
        headers: {
          ...noStore,
          Location: {
            required: true,
            description: 'Đường dẫn để nhả lượt giữ',
            schema: { type: 'string', format: 'uri-reference' },
          },
        },
        content: json(result),
      },
      ...commonErrors,
      400: failure(
        'MALFORMED_JSON khi JSON sai cú pháp. INVALID_IDEMPOTENCY_KEY khi thiếu khóa hoặc khóa không phải UUID.',
      ),
      404: failure('SHOWTIME_NOT_FOUND hoặc SEAT_NOT_FOUND.'),
      409: failure(
        'SHOWTIME_NOT_ON_SALE, SEAT_TAKEN, REQUEST_IN_PROGRESS hoặc ACTIVE_HOLD_EXISTS. Khi có lượt cũ, kiểm tra details.holdId và details.expiresAt trước khi đổi ghế.',
      ),
      413: failure('PAYLOAD_TOO_LARGE khi JSON vượt 100 KB.'),
      422: failure(
        'SEAT_LIMIT_EXCEEDED khi chọn quá 8 ghế. INVALID_SEAT_SELECTION khi danh sách rỗng hoặc trùng ghế. VALIDATION_ERROR cho lỗi schema khác. LONE_SEAT_VIOLATION khi tạo ghế lẻ. IDEMPOTENCY_KEY_REUSED khi cùng khóa nhưng khác body.',
      ),
    },
  });

  registry.registerPath({
    method: 'get',
    path: `${basePath}/active`,
    operationId: 'getActiveSeatHold',
    tags: ['Seat Hold'],
    summary: 'Tra cứu lượt giữ hiện tại của người gọi',
    description:
      'Ưu tiên JWT. Không gia hạn ghế. Mặc định 240 yêu cầu/phút/IP theo giới hạn đọc riêng.',
    security: ownerAuth,
    responses: {
      200: {
        description: 'data là null nếu không còn lượt giữ hiệu lực.',
        headers: noStore,
        // A nullable $ref emitted as allOf would still reject null.
        content: json(z.object({ data: z.union([hold, z.null()]) })),
      },
      ...commonErrors,
    },
  });

  registry.registerPath({
    method: 'delete',
    path: `${basePath}/{id}`,
    operationId: 'releaseSeatHold',
    tags: ['Seat Hold'],
    summary: 'Nhả toàn bộ ghế trong lượt giữ',
    description:
      'Ưu tiên JWT. Chấp nhận lượt của chính chủ đã hết hạn nếu bản ghi còn tồn tại. Mặc định 20 yêu cầu/phút theo IP và theo chủ.',
    security: ownerAuth,
    request: { params: seatHoldIdParamsSchema },
    responses: {
      204: { description: 'Đã nhả ghế, không có nội dung phản hồi.', headers: noStore },
      ...holdErrors,
    },
  });

  registry.registerPath({
    method: 'put',
    path: `${basePath}/{id}/owner`,
    operationId: 'transferSeatHoldOwner',
    tags: ['Seat Hold'],
    summary: 'Chuyển lượt giữ của Guest sang Customer khi đăng nhập',
    description:
      'Cần đồng thời JWT Customer và token Guest. Gửi lại cùng yêu cầu khi lượt còn hiệu lực sẽ giữ nguyên ghế và thời hạn. Mặc định 10 yêu cầu/phút/Customer ngoài giới hạn chung theo IP.',
    security: [{ bearerAuth: [], guestToken: [] }],
    request: { params: seatHoldIdParamsSchema },
    responses: {
      200: {
        description: 'Lượt giữ hiện thuộc Customer, giữ nguyên holdId và expiresAt.',
        headers: noStore,
        content: json(result),
      },
      ...holdErrors,
      409: failure(
        'HOLD_EXPIRED nếu lượt đã hết hạn. ACTIVE_HOLD_EXISTS nếu Customer có lượt khác, cả hai lượt vẫn được giữ.',
      ),
    },
  });
}
