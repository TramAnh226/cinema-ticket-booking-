import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './apiClient';

export function genrePageOptions(page, pageSize) {
  return {
    queryKey: ['catalog', 'genres', { page, pageSize }],
    queryFn: ({ signal }) => apiFetch(`/genres?page=${page}&pageSize=${pageSize}`, { signal }),
  };
}

export async function mutateCatalog(client, resource, { method, id, values, poster }) {
  const path = poster ? `/movies/${id}/poster` : id ? `/${resource}/${id}` : `/${resource}`;
  let result;
  try {
    result = await apiFetch(path, { method, body: JSON.stringify(values) });
  } catch (error) {
    if (error.status === 404) await client.invalidateQueries({ queryKey: ['catalog', resource] });
    throw error;
  }
  const keys =
    resource === 'movies'
      ? ['movies', 'movie', 'suggest']
      : method === 'POST'
        ? ['genres']
        : ['genres', 'movies', 'movie'];
  const refresh = keys.map((key) => client.invalidateQueries({ queryKey: ['catalog', key] }));
  if (poster) {
    // Refresh showtime details without refetching seat maps.
    refresh.push(
      client.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] === 'showtimes' && queryKey.length === 2,
      }),
    );
  }
  await Promise.all(refresh);
  return result;
}

export function useCatalogMutation(resource) {
  const client = useQueryClient();
  return useMutation({ mutationFn: (input) => mutateCatalog(client, resource, input) });
}

export function movieError(error) {
  if (error.code === 'MOVIE_HAS_ACTIVE_SHOWTIMES')
    return 'Chưa thể kết thúc phim vì vẫn còn suất chiếu chưa kết thúc.';
  if (error.code === 'RESOURCE_IN_USE')
    return 'Phim đang được sử dụng. Hãy kiểm tra các suất chiếu liên quan trước khi xóa.';
  if (error.status === 403) return 'Bạn không có quyền quản lý phim.';
  if (error.status === 404) return 'Phim không còn tồn tại. Vui lòng kiểm tra lại danh sách.';
  if (error.status === 400 || error.status === 422) return 'Vui lòng kiểm tra lại thông tin phim.';
  return genreError(error);
}

export function genreError(error) {
  if (error.code === 'RESOURCE_IN_USE')
    return 'Có phim đang sử dụng thể loại này. Hãy cập nhật các phim liên quan trước khi xóa.';
  if (error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (error.status === 403) return 'Bạn không có quyền quản lý thể loại.';
  if (error.status === 404)
    return 'Thể loại này không còn tồn tại. Vui lòng kiểm tra lại danh sách.';
  if (error.status === 429) return 'Có quá nhiều yêu cầu. Vui lòng thử lại sau.';
  if (error.status === 400 || error.status === 422)
    return 'Vui lòng kiểm tra lại thông tin thể loại.';
  return 'Không thể kết nối hoặc xử lý yêu cầu. Vui lòng thử lại.';
}
