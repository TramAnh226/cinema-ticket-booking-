import { describe, expect, it } from 'vitest';
import { parseCatalog, readCatalog, toMovieRow } from '../src/db/fixtures/catalog.js';

const fixture = await readCatalog();
const modified = (change) => {
  const input = structuredClone(fixture);
  change(input);
  return input;
};

describe('catalog fixture validation', () => {
  it('accepts the supplied catalog and maps only business fields', () => {
    const catalog = parseCatalog(fixture);
    expect(catalog.genres).toHaveLength(18);
    expect(catalog.movies).toHaveLength(15);
    expect(catalog.movies.reduce((n, movie) => n + movie.genres.length, 0)).toBe(45);
    const row = toMovieRow(catalog.movies[0]);
    expect(row.cast_members).toBe(fixture.movies[0].cast);
    for (const key of [
      'id',
      'cast',
      'genres',
      'source_urls',
      'poster_candidate_url',
      'metadata_review',
    ]) {
      expect(row).not.toHaveProperty(key);
    }
    expect(row.release_date).toBe(fixture.movies[0].release_date);
    expect(row.poster_url).toBe(fixture.movies[0].poster_url);
    for (const movie of catalog.movies) {
      expect(movie.poster_url).toMatch(/^\/images\/movies\/[a-z0-9-]+\.svg$/);
      expect(movie.trailer_url).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=[a-zA-Z0-9_-]{11}$/);
      for (const key of ['original_title', 'description', 'director', 'cast', 'country', 'language', 'age_rating', 'release_date']) {
        expect(movie[key]).toBeTruthy();
      }
    }
  });

  it.each([
    [
      'duplicate movie slug',
      (c) => {
        c.movies[1].slug = c.movies[0].slug;
      },
    ],
    [
      'duplicate genre slug',
      (c) => {
        c.genres[1].slug = c.genres[0].slug;
      },
    ],
    [
      'unknown genre',
      (c) => {
        c.movies[0].genres = ['missing'];
      },
    ],
    [
      'duplicate movie genre',
      (c) => {
        c.movies[0].genres.push(c.movies[0].genres[0]);
      },
    ],
    [
      'empty genres',
      (c) => {
        c.movies[0].genres = [];
      },
    ],
    [
      'empty title',
      (c) => {
        c.movies[0].title = '  ';
      },
    ],
    [
      'empty genre name',
      (c) => {
        c.genres[0].name = ' ';
      },
    ],
    [
      'invalid slug',
      (c) => {
        c.movies[0].slug = '../movie';
      },
    ],
    [
      'zero duration',
      (c) => {
        c.movies[0].duration_minutes = 0;
      },
    ],
    [
      'fractional duration',
      (c) => {
        c.movies[0].duration_minutes = 1.5;
      },
    ],
    [
      'impossible date',
      (c) => {
        c.movies[0].release_date = '2026-02-30';
      },
    ],
    [
      'timestamp instead of date',
      (c) => {
        c.movies[0].release_date = '2026-12-04T00:00:00Z';
      },
    ],
    [
      'invalid rating',
      (c) => {
        c.movies[0].age_rating = 'PG-13';
      },
    ],
    [
      'missing rating while showing',
      (c) => {
        c.movies[0].age_rating = null;
      },
    ],
    [
      'invalid status',
      (c) => {
        c.movies[0].status = 'on_sale';
      },
    ],
    [
      'poster traversal',
      (c) => {
        c.movies[0].poster_url = '/images/movies/../secret.png';
      },
    ],
    [
      'unsafe trailer',
      (c) => {
        c.movies[0].trailer_url = 'javascript:alert(1)';
      },
    ],
  ])('rejects %s before seeding', (_label, change) => {
    expect(() => parseCatalog(modified(change))).toThrow();
  });

  it('allows unknown optional metadata for a coming-soon movie', () => {
    const catalog = parseCatalog(
      modified((c) => {
        Object.assign(c.movies[0], {
          status: 'coming_soon',
          age_rating: null,
          release_date: null,
          trailer_url: null,
        });
        delete c.movies[0].director;
      }),
    );
    expect(catalog.movies[0].director).toBeNull();
    expect(catalog.movies[0].age_rating).toBeNull();
  });
});
