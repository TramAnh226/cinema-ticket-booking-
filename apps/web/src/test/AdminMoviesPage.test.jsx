import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { movieDetailOptions, movieListOptions, movieSuggestOptions } from '../lib/catalogApi';
import { apiFetch } from '../lib/apiClient';
import AdminMoviesPage from '../pages/admin/AdminMoviesPage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));

const genre = { id: '00000000-0000-4000-8000-000000000001', name: 'Hài' };
const movie = {
  id: '00000000-0000-4000-8000-000000000002',
  title: 'Phim mẫu',
  slug: 'phim-mau',
  genres: [genre],
  releaseDate: '2026-12-01',
  ageRating: 'T16',
  status: 'ended',
  durationMinutes: 90,
  director: 'An',
};
const button = (name) => screen.getByRole('button', { name });
let rows;
beforeEach(() => {
  rows = [movie];
  apiFetch.mockReset().mockImplementation(async (path, options) => {
    if (path.startsWith('/genres')) return { data: [genre], pagination: { totalPages: 1 } };
    if (options.method === 'DELETE') {
      rows = [];
      return null;
    }
    return { data: rows, pagination: { total: rows.length, totalPages: rows.length } };
  });
});

function setup(search = '') {
  const router = createMemoryRouter([{ path: '/admin/movies', element: <AdminMoviesPage /> }], {
    initialEntries: ['/admin/movies' + search],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), router, client };
}

it('tải cả phim đã kết thúc và mở chi tiết từ dữ liệu danh sách', async () => {
  const { user } = setup();
  await screen.findByText('Phim mẫu');
  expect(apiFetch.mock.calls.find(([url]) => url.startsWith('/movies'))[0]).toContain('status=all');
  expect(screen.getByRole('cell', { name: '01/12/2026' })).toBeInTheDocument();
  await user.click(button('Xem chi tiết Phim mẫu'));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('An')).toBeVisible();
  expect(dialog.getByText('Đã kết thúc')).toBeVisible();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(button('Xem chi tiết Phim mẫu')).toHaveFocus());
});

it('giữ bộ lọc khi tìm phim, đưa về trang đầu và cho đặt lại', async () => {
  const { user, router } = setup(
    '?status=ended&ageRating=T16&genreId=' + genre.id + '&sort=title_asc&page=2',
  );
  await screen.findByText('Phim mẫu');
  await user.type(screen.getByRole('combobox', { name: 'Tìm theo tên phim' }), 'mẫu{Enter}');
  const params = new URLSearchParams(router.state.location.search);
  expect(Object.fromEntries(params)).toEqual({
    q: 'mẫu',
    status: 'ended',
    genreId: genre.id,
    ageRating: 'T16',
    sort: 'title_asc',
  });
  await user.click(button('Đặt lại bộ lọc'));
  expect(router.state.location.search).toBe('');
  expect(screen.queryByRole('button', { name: 'Đặt lại bộ lọc' })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Trạng thái' })).toHaveFocus();
});

it('chuyển trang với đúng truy vấn và giữ trạng thái', async () => {
  apiFetch.mockImplementation(async (path) =>
    path.startsWith('/genres')
      ? { data: [], pagination: { totalPages: 0 } }
      : { data: [movie], pagination: { total: 11, totalPages: 2 } },
  );
  const { user } = setup('?status=ended');
  await screen.findByText('Phim mẫu');
  await user.click(button('Trang sau'));
  await screen.findByText('Trang 2 / 2');
  const request = apiFetch.mock.calls.map(([url]) => url).find((url) => url.includes('page=2'));
  expect(request).toContain('status=ended');
  expect(button('Trang sau')).toBeDisabled();
});

it('hủy xóa giữ phim, xác nhận mới gửi DELETE và làm mới cache gợi ý', async () => {
  const { user, client } = setup();
  const queries = [
    movieDetailOptions(movie.slug),
    movieListOptions({ status: 'ended' }),
    movieSuggestOptions({ q: 'phim', limit: 8 }),
  ];
  for (const query of queries) client.setQueryData(query.queryKey, {});
  await screen.findByText('Phim mẫu');
  await user.click(button('Xóa Phim mẫu'));
  await user.click(button('Hủy'));
  await waitFor(() => expect(button('Xóa Phim mẫu')).toHaveFocus());
  expect(rows).toHaveLength(1);
  await user.click(button('Xóa Phim mẫu'));
  await user.click(button('Xóa phim'));
  await screen.findByText('Không có phim phù hợp.');
  expect(apiFetch).toHaveBeenCalledWith(
    '/movies/' + movie.id,
    expect.objectContaining({ method: 'DELETE' }),
  );
  for (const query of queries)
    expect(client.getQueryState(query.queryKey).isInvalidated).toBe(true);
  await waitFor(() => expect(screen.getByRole('link', { name: 'Thêm phim' })).toHaveFocus());
});

it('giữ phim và hiện lý do khi API trả 409 do tham chiếu', async () => {
  const { user } = setup();
  await screen.findByText('Phim mẫu');
  await user.click(button('Xóa Phim mẫu'));
  apiFetch.mockRejectedValueOnce({ status: 409, code: 'RESOURCE_IN_USE' });
  await user.click(button('Xóa phim'));
  expect(await screen.findByRole('alert')).toHaveTextContent('suất chiếu');
  await waitFor(() => expect(button('Hủy')).toHaveFocus());
  await user.click(button('Hủy'));
  await waitFor(() => expect(screen.getByText('Phim mẫu')).toBeVisible());
});

it('thử lại khi tải phim lỗi mà không làm mất bộ lọc', async () => {
  const fetch = apiFetch.getMockImplementation();
  let failed = false;
  apiFetch.mockImplementation(async (path, options) => {
    if (!failed && path.startsWith('/movies')) {
      failed = true;
      throw new Error('offline');
    }
    return fetch(path, options);
  });
  const { user, router } = setup('?status=ended');
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được danh sách phim');
  await user.click(button('Thử lại'));
  expect(await screen.findByText('Phim mẫu')).toBeVisible();
  expect(router.state.location.search).toBe('?status=ended');
});

it('cho quay về trang trước sau khi xóa phim cuối trang và giữ bộ lọc', async () => {
  const fetch = apiFetch.getMockImplementation();
  apiFetch.mockImplementation(async (path, options) => {
    if (path.startsWith('/genres') || options.method === 'DELETE') return fetch(path, options);
    return {
      data: path.includes('page=2') ? rows : [{ ...movie, title: 'Phim trang đầu' }],
      pagination: { total: 10 + rows.length, totalPages: 1 + rows.length },
    };
  });
  const { user, router } = setup('?status=ended&page=2');
  await screen.findByText('Phim mẫu');
  await user.click(button('Xóa Phim mẫu'));
  await user.click(button('Xóa phim'));
  await user.click(await screen.findByRole('button', { name: 'Về trang 1' }));
  expect(await screen.findByText('Phim trang đầu')).toBeVisible();
  expect(new URLSearchParams(router.state.location.search).get('status')).toBe('ended');
});

it.each([
  [403, 'Bạn không có quyền quản lý phim.'],
  [404, 'Phim không còn tồn tại.'],
])('báo lỗi %i khi xóa và đồng bộ danh sách nếu phim đã biến mất', async (status, message) => {
  const { user } = setup();
  await screen.findByText('Phim mẫu');
  await user.click(button('Xóa Phim mẫu'));
  if (status === 404) rows = [];
  apiFetch.mockRejectedValueOnce({ status });
  await user.click(button('Xóa phim'));
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  await user.click(button('Hủy'));
  expect(
    await screen.findByText(status === 404 ? 'Không có phim phù hợp.' : 'Phim mẫu'),
  ).toBeVisible();
});
