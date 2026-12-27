import { movieListQuerySchema } from '@cinema/shared';
import { MOVIE_PAGE_SIZE } from './movieConstants';

export const movieStatusLabels = {
  now_showing: 'Đang chiếu',
  coming_soon: 'Sắp chiếu',
  ended: 'Đã kết thúc',
};

export function parseMovieKeyword(value) {
  const parsed = movieListQuerySchema.shape.q.safeParse(value);
  if (parsed.success) return { value: parsed.data ?? '' };

  const error = parsed.error.issues.some((issue) => issue.code === 'too_big')
    ? 'Từ khóa không được vượt quá 100 ký tự.'
    : 'Từ khóa không hợp lệ.';
  return { value, error };
}

// Preserve an invalid keyword so the page can show it and pause the results query.
export function readMovieFilters(params) {
  const filters = { page: 1, pageSize: MOVIE_PAGE_SIZE };
  const keyword = parseMovieKeyword(params.get('q') ?? undefined);
  if (keyword.value || keyword.error) filters.q = keyword.value;
  if (keyword.error) filters.qError = keyword.error;
  for (const key of ['status', 'genreId', 'ageRating', 'sort', 'page']) {
    const value = params.get(key);
    if (!value) continue;
    const parsed = movieListQuerySchema.shape[key].safeParse(value);
    if (parsed.success) filters[key] = parsed.data;
  }
  return filters;
}

export function writeMovieFilters(filters) {
  const params = new URLSearchParams();
  if (filters.q !== undefined) params.set('q', filters.q);
  for (const key of ['status', 'genreId', 'ageRating', 'sort', 'page']) {
    if (filters[key] && !(key === 'page' && filters[key] === 1)) {
      params.set(key, String(filters[key]));
    }
  }
  return params;
}

// The customer catalog exposes three tabs. Old ended links remain discoverable in All.
export function resolveMovieListFilters(params) {
  const filters = readMovieFilters(params);
  const status = filters.status === 'ended' ? 'all' : (filters.status ?? (filters.q !== undefined ? 'all' : 'now_showing'));
  return { ...filters, status };
}

export function defaultMovieSort(status) {
  return status === 'coming_soon' ? 'release_asc' : 'release_desc';
}
