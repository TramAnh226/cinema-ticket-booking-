import { z } from 'zod';

export const showtimeListQuerySchema = z
  .object({
    cinemaId: z.uuid('ID rạp không hợp lệ').optional(),

    date: z.iso.date('Ngày không hợp lệ, định dạng YYYY-MM-DD'),

    format: z.enum(['2D', '3D', 'IMAX']).optional(),

    timeSlot: z
      .enum(['morning', 'afternoon', 'evening', 'night'])
      .optional(),
  })
  .strict();

export const showtimeDetailParamsSchema = z
  .object({
    id: z.uuid('ID suất chiếu không hợp lệ'),
  })
  .strict();