import { z } from 'zod';
import { MAX_SEATS_PER_BOOKING } from '../constants.js';

export const createSeatHoldSchema = z
  .object({
    showtimeId: z.uuid('ID suất chiếu không hợp lệ').toLowerCase(),
    seatIds: z
      .array(z.uuid('ID ghế không hợp lệ').toLowerCase())
      .min(1, 'Chọn ít nhất một ghế')
      .max(MAX_SEATS_PER_BOOKING, `Mỗi lượt giữ tối đa ${MAX_SEATS_PER_BOOKING} ghế`)
      .refine((ids) => new Set(ids).size === ids.length, 'ID ghế không được trùng'),
  })
  .strict();

export const seatHoldIdParamsSchema = z.object({
  id: z.uuid('ID lượt giữ ghế không hợp lệ').toLowerCase(),
});
