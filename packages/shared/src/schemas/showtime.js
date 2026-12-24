import { z } from 'zod';

const formatEnum = z.enum(['2D', '3D', 'IMAX']);
const statusEnum = z.enum(['scheduled', 'on_sale', 'started', 'completed']);
const isoOffsetDateTime = z.iso.datetime({ offset: true, message: 'Thời gian phải theo định dạng ISO 8601 có múi giờ' });

export const showtimeListQuerySchema = z
  .object({
    cinemaId: z.uuid('ID rạp không hợp lệ').optional(),

    movieId: z.uuid('ID phim không hợp lệ').optional(),

    date: z.iso.date('Ngày không hợp lệ, định dạng YYYY-MM-DD'),

    format: formatEnum.optional(),

    timeSlot: z
      .enum(['morning', 'afternoon', 'evening', 'night'])
      .optional(),

    page: z.coerce.number().int().min(1).default(1),

    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const showtimeDetailParamsSchema = z
  .object({
    id: z.uuid('ID suất chiếu không hợp lệ'),
  })
  .strict();

export const manageShowtimeListQuerySchema = z
  .object({
    cinemaId: z.uuid('ID rạp không hợp lệ').optional(),
    screenId: z.uuid('ID phòng chiếu không hợp lệ').optional(),
    movieId: z.uuid('ID phim không hợp lệ').optional(),
    date: z.iso.date('Ngày không hợp lệ, định dạng YYYY-MM-DD').optional(),
    status: statusEnum.optional(),
    format: formatEnum.optional(),
  })
  .strict();

const showtimeWritableFields = {
  movieId: z.uuid('ID phim không hợp lệ'),
  screenId: z.uuid('ID phòng chiếu không hợp lệ'),
  format: formatEnum,
  startsAt: isoOffsetDateTime,
  endsAt: isoOffsetDateTime,
};

export const createShowtimeSchema = z
  .object(showtimeWritableFields)
  .strict()
  .refine((data) => Date.parse(data.endsAt) > Date.parse(data.startsAt), {
    message: 'Thời gian kết thúc phải sau thời gian bắt đầu',
    path: ['endsAt'],
  });

export const updateShowtimeSchema = z
  .object(showtimeWritableFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần ít nhất một trường để cập nhật',
  })
  .refine(
    (data) =>
      !(data.startsAt && data.endsAt) || Date.parse(data.endsAt) > Date.parse(data.startsAt),
    {
      message: 'Thời gian kết thúc phải sau thời gian bắt đầu',
      path: ['endsAt'],
    },
  );

export const updateShowtimeStatusSchema = z
  .object({
    status: statusEnum,
  })
  .strict();
