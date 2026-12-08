import { readFile } from 'node:fs/promises';
import { z } from 'zod';

const slug = (max) =>
  z
    .string()
    .max(max)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const optionalText = (max) => z.string().trim().max(max).nullable().default(null);
const genreSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug: slug(100),
});
const movieSchema = z
  .object({
    title: z.string().trim().min(1).max(255),
    original_title: optionalText(255),
    slug: slug(255),
    description: optionalText(10000),
    duration_minutes: z.number().int().positive(),
    director: optionalText(255),
    cast: optionalText(5000),
    country: optionalText(255),
    language: optionalText(20),
    age_rating: z.enum(['P', 'K', 'T13', 'T16', 'T18']).nullable().default(null),
    release_date: z.iso.date().nullable().default(null),
    poster_url: z
      .string()
      .regex(/^\/images\/movies\/[a-z0-9-]+\.(?:svg|webp|jpg|jpeg|png)$/)
      .nullable()
      .default(null),
    trailer_url: z
      .url({ protocol: /^https$/ })
      .nullable()
      .default(null),
    status: z.enum(['coming_soon', 'now_showing', 'ended']),
    genres: z.array(slug(100)).min(1),
  })
  .superRefine((movie, ctx) => {
    if (movie.status === 'now_showing' && movie.age_rating === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['age_rating'],
        message: 'Phim đang chiếu cần phân loại tuổi',
      });
    }
    if (new Set(movie.genres).size !== movie.genres.length) {
      ctx.addIssue({ code: 'custom', path: ['genres'], message: 'Thể loại của phim bị trùng' });
    }
  });

const catalogSchema = z
  .object({
    genres: z.array(genreSchema).min(1),
    movies: z.array(movieSchema).min(1),
  })
  .superRefine((catalog, ctx) => {
    for (const key of ['genres', 'movies']) {
      const seen = new Set();
      catalog[key].forEach((item, index) => {
        if (seen.has(item.slug)) {
          ctx.addIssue({
            code: 'custom',
            path: [key, index, 'slug'],
            message: 'Slug bị trùng trong fixture',
          });
        }
        seen.add(item.slug);
      });
    }
    const genreSlugs = new Set(catalog.genres.map((genre) => genre.slug));
    catalog.movies.forEach((movie, index) => {
      movie.genres.forEach((value, genreIndex) => {
        if (!genreSlugs.has(value)) {
          ctx.addIssue({
            code: 'custom',
            path: ['movies', index, 'genres', genreIndex],
            message: `Không tìm thấy thể loại ${value} trong fixture`,
          });
        }
      });
    });
  });

// Zod strips research/source fields; only declared business data can reach SQL.
export function parseCatalog(input) {
  return catalogSchema.parse(input);
}

export async function readCatalog() {
  const file = new URL('./cinevn-catalog-30-release-date.json', import.meta.url);
  return JSON.parse(await readFile(file, 'utf8'));
}

export function toMovieRow(movie) {
  const { genres: _genres, cast, ...row } = movie;
  return { ...row, cast_members: cast };
}
