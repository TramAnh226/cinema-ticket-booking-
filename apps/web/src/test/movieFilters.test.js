import { describe, expect, it } from 'vitest';
import { defaultMovieSort, readMovieFilters, resolveMovieListFilters, writeMovieFilters } from '../lib/movieFilters';

describe('Movie filter URL state', () => {
  it('provides pagination defaults', () => {
    expect(readMovieFilters(new URLSearchParams())).toEqual({ page: 1, pageSize: 12 });
  });
  it('preserves search terms and allowlisted filters across navigation', () => {
    const query = new URLSearchParams('q=Phim+Vi%E1%BB%87t&status=now_showing&ageRating=T16&sort=title_asc&page=2');
    const filters = readMovieFilters(query);
    expect(filters.q).toBe('Phim Việt');
    expect(filters.page).toBe(2);
    expect(readMovieFilters(writeMovieFilters(filters))).toEqual(filters);
  });
  it('ignores malformed values and unsupported keys', () => {
    const query = new URLSearchParams('page=-1&genreId=bad&sort=invalid&status=unknown&foo=bar');
    expect(readMovieFilters(query)).toEqual({ page: 1, pageSize: 12 });
  });
  it.each(['a'.repeat(101), 'a\u0001b', '\u0301\u0301', '   ', ''])('keeps an invalid keyword from the URL and reports its error', (q) => {
    const filters = resolveMovieListFilters(new URLSearchParams({ q }));
    expect(filters.q).toBe(q);
    expect(filters.qError).toMatch(/^Từ khóa/);
    expect(writeMovieFilters(filters).get('q')).toBe(q);
  });
  it('omits empty filters and default page when writing the URL', () => {
    expect(writeMovieFilters({ page: 1, pageSize: 12, q: undefined, ageRating: 'P' }).toString()).toBe('ageRating=P');
  });
});


describe('Customer catalog defaults', () => {
  it('starts with currently showing movies', () => {
    expect(resolveMovieListFilters(new URLSearchParams()).status).toBe('now_showing');
  });
  it('keeps ended films discoverable in the all-movies tab', () => {
    expect(resolveMovieListFilters(new URLSearchParams('status=ended')).status).toBe('all');
    expect(resolveMovieListFilters(new URLSearchParams('status=all')).status).toBe('all');
  });
  it('searches the full catalog for a keyword without an explicit status', () => {
    expect(resolveMovieListFilters(new URLSearchParams('q=Dune')).status).toBe('all');
    expect(resolveMovieListFilters(new URLSearchParams('q=Dune&status=coming_soon')).status).toBe('coming_soon');
  });
  it('defaults upcoming films to earliest release and showing films to latest release', () => {
    expect(defaultMovieSort('coming_soon')).toBe('release_asc');
    expect(defaultMovieSort('now_showing')).toBe('release_desc');
    expect(defaultMovieSort('all')).toBe('release_desc');
  });
  it('preserves an explicit sort and page in the URL', () => {
    const filters = resolveMovieListFilters(new URLSearchParams('status=coming_soon&sort=title_asc&page=2'));
    expect(filters.sort).toBe('title_asc');
    expect(filters.page).toBe(2);
    expect(resolveMovieListFilters(writeMovieFilters(filters))).toEqual(filters);
  });
});
