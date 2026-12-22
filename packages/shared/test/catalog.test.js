import { describe, expect, it } from 'vitest';
import {
  posterUrlSchema,
  catalogIdParamsSchema,
  catalogSlugParamsSchema,
  movieListQuerySchema,
  movieSuggestQuerySchema,
  isLocalPosterUrl,
  isSupportedPosterUrl,
} from '../src/index.js';
import {
  createMovieSchema,
  updateMovieSchema,
  createGenreSchema,
  updateGenreSchema,
} from '../src/index.js';

const validMovie = {
  title: 'Phim mẫu',
  slug: 'phim-mau',
  durationMinutes: 100,
  status: 'coming_soon',
  genreIds: ['00000000-0000-4000-8000-000000000001'],
};

describe('Catalog write schemas', () => {
  it('accepts minimal movie data and preserves omitted PATCH fields', () => {
    expect(createMovieSchema.parse(validMovie)).toEqual(validMovie);
    expect(updateMovieSchema.parse({ title: 'Tên mới' })).toEqual({ title: 'Tên mới' });
    expect(updateMovieSchema.parse({ releaseDate: null })).toEqual({ releaseDate: null });
  });
  it('accepts project poster URLs in responses but rejects client-supplied CDN paths', () => {
    const url =
      'https://res.cloudinary.com/x9plhzeb/image/upload/v123/cinema/posters/00000000-0000-4000-8000-000000000001.webp';
    const localUrl = '/images/movies/demo.svg';
    expect(posterUrlSchema.safeParse(url).success).toBe(true);
    expect(isSupportedPosterUrl(url)).toBe(true);
    expect(isLocalPosterUrl(localUrl)).toBe(true);
    expect(isLocalPosterUrl(url)).toBe(false);
    expect(updateMovieSchema.safeParse({ posterUrl: url }).success).toBe(false);
    expect(createMovieSchema.safeParse({ ...validMovie, posterUrl: url }).success).toBe(false);
    expect(createMovieSchema.safeParse({ ...validMovie, posterUrl: localUrl }).success).toBe(true);
    expect(updateMovieSchema.safeParse({ posterUrl: null }).success).toBe(true);
    for (const invalid of [
      url.replace('x9plhzeb', 'other'),
      url.replace('https:', 'http:'),
      url.replace('.com/', '.com.evil/'),
      url.replace('posters/', 'posters/../'),
    ]) {
      expect(posterUrlSchema.safeParse(invalid).success).toBe(false);
    }
    expect(isSupportedPosterUrl('https://evil.example/poster.jpg')).toBe(false);
    expect(isSupportedPosterUrl('http://res.cloudinary.com/cinevn/image/upload/demo.jpg')).toBe(false);
  });
  it.each([
    { title: ' ' },
    { durationMinutes: 0 },
    { durationMinutes: 1.5 },
    { genreIds: [] },
    { genreIds: [validMovie.genreIds[0], validMovie.genreIds[0]] },
    { releaseDate: '2026-02-30' },
    { ageRating: 'PG-13' },
    { status: 'now_showing' },
    { trailerUrl: 'javascript:alert(1)' },
    { posterUrl: '/images/movies/../secret.png' },
    { unsupported: true },
  ])('rejects invalid movie creation data %j', (change) => {
    expect(createMovieSchema.safeParse({ ...validMovie, ...change }).success).toBe(false);
  });
  it('rejects empty PATCH payloads, unsupported fields and empty genre lists', () => {
    for (const patch of [{}, { id: 'override' }, { genreIds: [] }, { title: null }]) {
      expect(updateMovieSchema.safeParse(patch).success).toBe(false);
    }
  });
  it('validates genre names and slugs and rejects empty PATCH payloads', () => {
    expect(createGenreSchema.parse({ name: ' Hài ', slug: 'comedy' }).name).toBe('Hài');
    expect(createGenreSchema.safeParse({ name: ' ', slug: 'comedy' }).success).toBe(false);
    expect(updateGenreSchema.safeParse({}).success).toBe(false);
  });
});

describe('Catalog read schemas', () => {
  it('uses default pagination when no query is provided', () => {
    expect(movieListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });
  it('coerces numeric query strings and accepts the all status filter', () => {
    expect(movieListQuerySchema.parse({ page: '2', pageSize: '5', status: 'all' })).toEqual({
      page: 2,
      pageSize: 5,
      status: 'all',
    });
  });
  it.each([
    { page: '0' },
    { pageSize: '101' },
    { page: '1.5' },
    { status: "' OR 1=1 --" },
    { sort: 'title; DROP TABLE movies' },
    { pageSize: ['5', '10'] },
  ])('rejects invalid query parameters %j', (input) => {
    expect(movieListQuerySchema.safeParse(input).success).toBe(false);
  });
  it('validates UUIDs and slugs before querying', () => {
    expect(catalogIdParamsSchema.safeParse({ id: 'sai-id' }).success).toBe(false);
    expect(catalogSlugParamsSchema.safeParse({ slug: '../secret' }).success).toBe(false);
    expect(catalogSlugParamsSchema.parse({ slug: 'phim-2026' }).slug).toBe('phim-2026');
  });
});


describe('Movie search queries', () => {
  it('accepts trimmed search and allowlisted filters and sorts', () => {
    const genreId = '550e8400-e29b-41d4-a716-446655440000';
    expect(movieListQuerySchema.parse({ q: ' Dune ', genreId, ageRating: 'T16', sort: 'title_asc' }))
      .toEqual({ page: 1, pageSize: 20, q: 'Dune', genreId, ageRating: 'T16', sort: 'title_asc' });
  });
  it('requires a bounded suggestion term and limit', () => {
    expect(movieSuggestQuerySchema.parse({ q: ' Dune ' })).toEqual({ q: 'Dune', limit: 8 });
    for (const input of [{ q: 'a' }, { q: 'ab', limit: 11 }, { q: 'a'.repeat(101) }, { q: 'ab', sort: 'unknown' }]) {
      expect(movieSuggestQuerySchema.safeParse(input).success).toBe(false);
    }
  });
});
