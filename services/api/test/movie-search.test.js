import { describe, expect, it } from 'vitest';
import { escapeMovieSearch, movieSearchExpression, normalizeMovieSearch } from '../src/db/movie-search.js';

describe('Movie search normalization', () => {
  it('folds Vietnamese accents and case consistently', () => {
    expect(normalizeMovieSearch('Bắt Cá Ba Tay')).toBe('bat ca ba tay');
    expect(normalizeMovieSearch('Địa Đạo')).toBe('dia dao');
    expect(normalizeMovieSearch('Ngày Con Còn Mẹ'.normalize('NFD'))).toBe('ngay con con me');
  });
  it('escapes LIKE wildcards and restricts SQL identifiers', () => {
    expect(escapeMovieSearch('100%_!')).toBe('100!%!_!!');
    expect(() => movieSearchExpression('title; DROP TABLE movies')).toThrow();
  });
});
