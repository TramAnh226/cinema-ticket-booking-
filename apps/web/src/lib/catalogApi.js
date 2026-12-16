import { apiFetch } from './apiClient';

function catalogRequest(path, params, signal) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(name, String(value));
  }
  const suffix = query.size ? `?${query}` : '';
  return apiFetch(`${path}${suffix}`, { signal, skipAuthRefresh: true });
}

export function movieListOptions(filters) {
  return {
    queryKey: ['catalog', 'movies', filters],
    staleTime: 60_000,
    queryFn: ({ signal }) => catalogRequest('/movies', filters, signal),
  };
}

export function movieSuggestOptions(filters) {
  return {
    queryKey: ['catalog', 'suggest', filters],
    queryFn: ({ signal }) => catalogRequest('/movies/suggest', filters, signal),
    enabled: filters.q.length >= 2,
    staleTime: 60_000,
    retry: false,
  };
}

export function genreListOptions() {
  return {
    queryKey: ['catalog', 'genres'],
    queryFn: async ({ signal }) => {
      const first = await catalogRequest('/genres', { page: 1, pageSize: 100 }, signal);
      const genres = [...first.data];
      for (let page = 2; page <= first.pagination.totalPages; page += 1) {
        const next = await catalogRequest('/genres', { page, pageSize: 100 }, signal);
        genres.push(...next.data);
      }
      return genres;
    },
    staleTime: 5 * 60_000,
  };
}

export function movieDetailOptions(slug) {
  return {
    queryKey: ['catalog', 'movie', slug],
    staleTime: 60_000,
    queryFn: ({ signal }) => catalogRequest(`/movies/by-slug/${encodeURIComponent(slug)}`, {}, signal),
  };
}
