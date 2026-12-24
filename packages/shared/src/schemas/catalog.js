import { z } from 'zod';
import { MAX_PAGE_SIZE, POSTER_CLOUD_NAME } from '../constants.js';

export const POSTER_MAX_BYTES = 350 * 1024;
const localPoster = /^\/images\/movies\/[a-z0-9-]+\.(?:svg|webp|jpg|jpeg|png)$/;
const cloudPoster = new RegExp(
  '^https://res[.]cloudinary[.]com/' +
    POSTER_CLOUD_NAME +
    '/image/upload/v[0-9]+/cinema/posters/[a-f0-9-]{36}[.]webp$',
);
export const posterUrlSchema = z.union([
  z.string().regex(localPoster),
  z.string().regex(cloudPoster),
]);
export const posterUploadSchema = z
  .object({
    image: z.string().min(1).base64().describe('Base64 thuần, tối đa 350 KiB sau giải mã'),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  })
  .strict();

const slugField = (max) =>
  z
    .string()
    .max(max)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug không hợp lệ');
const nullableText = (max) => z.string().trim().max(max).nullable().optional();

export function isLocalPosterUrl(value) {
  return typeof value === 'string' && localPoster.test(value);
}

export function isSupportedPosterUrl(value) {
  if (typeof value !== 'string') return false;
  if (isLocalPosterUrl(value)) return true;
  try {
    const parsed = new URL(value);
    const parts = parsed.pathname.split('/').filter(Boolean);
    return parsed.protocol === 'https:' &&
      parsed.hostname === 'res.cloudinary.com' &&
      !parsed.username && !parsed.password &&
      /^[a-z0-9_-]+$/i.test(parts[0] ?? '') &&
      parts[1] === 'image' && parts[2] === 'upload' &&
      Boolean(parts[3]);
  } catch {
    return false;
  }
}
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
    .regex(localPoster, 'Đường dẫn ảnh không hợp lệ')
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
const searchText = (min) =>
  z
    .string()
    .trim()
    .min(min)
    .max(100)
    .refine(
      (value) => !/\p{Cc}/u.test(value) && value.normalize('NFD').replace(/\p{M}/gu, '').trim().length > 0,
      'Từ khóa không hợp lệ',
    );
const movieFilterFields = {
  status: z.enum(['coming_soon', 'now_showing', 'ended', 'all']).optional(),
  genreId: z.uuid().optional(),
  ageRating: z.enum(['P', 'K', 'T13', 'T16', 'T18']).optional(),
};
export const movieListQuerySchema = genreListQuerySchema.extend({
  ...movieFilterFields,
  q: searchText(1).optional(),
  sort: z.enum(['release_desc', 'release_asc', 'title_asc', 'title_desc']).optional(),
});
export const movieSuggestQuerySchema = z
  .object({
    ...movieFilterFields,
    q: searchText(2),
    limit: z.coerce.number().int().min(1).max(10).default(8),
  })
  .strict();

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
  posterUrl: posterUrlSchema.nullable(),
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

export const movieSuggestionSchema = movieResponseSchema.pick({
  id: true,
  title: true,
  originalTitle: true,
  slug: true,
  releaseDate: true,
  posterUrl: true,
  status: true,
});
