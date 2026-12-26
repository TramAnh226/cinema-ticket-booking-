import { apiFetch } from './apiClient';

export function genrePageOptions(page, pageSize) {
  return {
    queryKey: ['catalog', 'genres', { page, pageSize }],
    queryFn: ({ signal }) => apiFetch(`/genres?page=${page}&pageSize=${pageSize}`, { signal }),
  };
}
