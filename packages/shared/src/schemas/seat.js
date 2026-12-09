import { z } from 'zod';

export const seatStatusParamsSchema = z.object({
  showtimeId: z.uuid('ID suất chiếu không hợp lệ'),
});