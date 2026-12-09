import { z } from 'zod';
import { MAX_PAGE_SIZE } from '../constants.js';

const slugField = (max) =>
  z
    .string()
    .max(max)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug không hợp lệ');
const nullableText = (max) => z.string().trim().max(max).nullable().optional();
const genreFields = {
  name: z.string().trim().min(1, 'Tên thể loại không được rỗng').max(100),
  slug: slugField(100),
};
export const createGenreSchema = z.object(genreFields).strict();
export const updateGenreSchema = createGenreSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật');

const movieFields = {
  title: z.string().trim().min(1, 'Tên phim không được rỗng').max(255),
  originalTitle: nullableText(255),
  slug: slugField(255),
  description: nullableText(10000),
  durationMinutes: z.number().int().positive('Thời lượng phải lớn hơn 0'),
  director: nullableText(255),
  castMembers: nullableText(5000),
  country: nullableText(255),
  language: nullableText(20),
  ageRating: z.enum(['P', 'K', 'T13', 'T16', 'T18']).nullable().optional(),
  releaseDate: z.iso.date().nullable().optional(),
  posterUrl: z
    .string()
    .regex(
      /^\/images\/movies\/[a-z0-9-]+\.(?:svg|webp|jpg|jpeg|png)$/,
      'Đường dẫn ảnh không hợp lệ',
    )
    .nullable()
    .optional(),
  trailerUrl: z
    .url({ protocol: /^https$/ })
    .nullable()
    .optional(),
  status: z.enum(['coming_soon', 'now_showing', 'ended']),
  genreIds: z
    .array(z.uuid())
    .min(1, 'Chọn ít nhất một thể loại')
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'Thể loại không được trùng'),
};
export const createMovieSchema = z
  .object(movieFields)
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === 'now_showing' && !data.ageRating) {
      ctx.addIssue({
        code: 'custom',
        path: ['ageRating'],
        message: 'Phim đang chiếu cần phân loại tuổi',
      });
    }
  });
export const updateMovieSchema = z
  .object(movieFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Cần ít nhất một trường để cập nhật');

export const catalogIdParamsSchema = z.object({ id: z.uuid('ID không hợp lệ') });
export const catalogSlugParamsSchema = z.object({
  slug: z
    .string()
    .max(255)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug không hợp lệ'),
});
export const genreListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  })
  .strict();
export const movieListQuerySchema = genreListQuerySchema.extend({
  status: z.enum(['coming_soon', 'now_showing', 'ended', 'all']).optional(),
});

export const genreResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
});
export const movieResponseSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  originalTitle: z.string().nullable(),
  slug: z.string(),
  description: z.string().nullable(),
  durationMinutes: z.number().int().positive(),
  director: z.string().nullable(),
  castMembers: z.string().nullable(),
  country: z.string().nullable(),
  language: z.string().nullable(),
  ageRating: z.enum(['P', 'K', 'T13', 'T16', 'T18']).nullable(),
  releaseDate: z.iso.date().nullable(),
  posterUrl: z.string().nullable(),
  trailerUrl: z.string().nullable(),
  status: z.enum(['coming_soon', 'now_showing', 'ended']),
  genres: z.array(genreResponseSchema),
});
export const catalogPaginationSchema = z.object({
  page: z.number().int().positive(),
  pageSize: z.number().int().positive().max(MAX_PAGE_SIZE),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});
