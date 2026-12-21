import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { movieDetailOptions, movieListOptions, movieSuggestOptions } from '../lib/catalogApi';
import { apiFetch } from '../lib/apiClient';
import AdminMovieFormPage from '../pages/admin/AdminMovieFormPage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));
const genres = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'Hài' },
  { id: '00000000-0000-4000-8000-000000000002', name: 'Gia đình' },
];
const movie = {
  id: '00000000-0000-4000-8000-000000000003',
  title: 'Phim cũ',
  slug: 'slug-cu',
  durationMinutes: 90,
  genres: [genres[0]],
  director: 'An',
  status: 'coming_soon',
  posterUrl: '/images/movies/demo.svg',
  releaseDate: '2026-12-10',
};
const list = '/admin/movies';
const edit = list + '/' + movie.id + '/edit';
const input = (name) => screen.getByLabelText(name, { exact: false });
const button = (name) => screen.getByRole('button', { name });
const writes = () => apiFetch.mock.calls.filter(([, options]) => options.method);

beforeEach(() => {
  apiFetch.mockReset().mockImplementation(async (path) => {
    if (path.startsWith('/genres')) return { data: genres, pagination: { totalPages: 1 } };
    return { data: movie };
  });
});
function setup(path = edit) {
  const router = createMemoryRouter(
    [
      { path: list + '/new', element: <AdminMovieFormPage /> },
      { path: list + '/:id/edit', element: <AdminMovieFormPage /> },
      { path: list, element: <p>Đã về danh sách</p> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, user: userEvent.setup(), client };
}

it('gợi ý slug tiếng Việt, giữ slug nhập tay và tạo phim với nhiều thể loại', async () => {
  const { user, client } = setup(list + '/new');
  const upcoming = movieListOptions({ status: 'coming_soon' });
  client.setQueryData(upcoming.queryKey, { data: [] });
  await screen.findByText('Thông tin phim');
  await user.type(input('Tên phim'), 'Đêm ở Đà Lạt!');
  expect(input('Slug')).toHaveValue('dem-o-da-lat');
  await user.clear(input('Slug'));
  await user.type(input('Slug'), 'dem-he');
  await user.type(input('Tên phim'), ' 2');
  await user.type(input('Thời lượng'), '105');
  const date = input('Ngày khởi chiếu');
  // Browsers without native date support expose a text input.
  date.type = 'text';
  await user.type(date, '2026-02-30');
  expect(date).not.toHaveAccessibleDescription();
  await user.clear(date);
  await user.type(date, '2026-12-04');
  expect(input('Ngày khởi chiếu')).toHaveAccessibleDescription(/04\/12\/2026/);
  await user.click(input('Hài'));
  await user.click(input('Gia đình'));
  await user.click(button('Thêm phim'));
  await screen.findByText('Đã về danh sách');
  expect(writes()).toHaveLength(1);
  const [url, options] = writes()[0];
  expect(url).toBe('/movies');
  expect(options.method).toBe('POST');
  expect(JSON.parse(options.body)).toMatchObject({
    slug: 'dem-he',
    durationMinutes: 105,
    releaseDate: '2026-12-04',
    genreIds: genres.map((g) => g.id),
    status: 'coming_soon',
  });
  expect(JSON.parse(options.body)).not.toHaveProperty('posterUrl');
  expect(client.getQueryState(upcoming.queryKey).isInvalidated).toBe(true);
});

it('không gửi form thiếu thể loại, thời lượng hoặc có trailer không phải HTTPS', async () => {
  const { user } = setup(list + '/new');
  await screen.findByText('Thông tin phim');
  await user.type(input('Đường dẫn trailer'), 'http://example.org');
  await user.click(button('Thêm phim'));
  expect(await screen.findByText('Chọn ít nhất một thể loại')).toBeVisible();
  expect(screen.getByText('Nhập đường dẫn HTTPS hợp lệ.')).toBeVisible();
  expect(input('Thời lượng')).toHaveAttribute('aria-invalid', 'true');
  expect(writes()).toHaveLength(0);
});

it('giữ slug, poster và bộ lọc, PATCH chỉ trường đã đổi, gửi null khi xóa', async () => {
  const { user, router, client } = setup(edit + '?page=2&status=all');
  const detail = movieDetailOptions(movie.slug);
  const results = movieListOptions({ q: 'phim' });
  const suggestions = movieSuggestOptions({ q: 'phim', limit: 8 });
  client.setQueryData(detail.queryKey, { data: movie });
  client.setQueryData(results.queryKey, { data: [movie] });
  client.setQueryData(suggestions.queryKey, { data: [movie] });
  await screen.findByDisplayValue(movie.title);
  expect(screen.getByRole('img')).toHaveAttribute('src', movie.posterUrl);
  await user.type(input('Tên phim'), ' 2');
  await user.clear(input('Đạo diễn'));
  expect(input('Ngày khởi chiếu')).toHaveAccessibleDescription(/10\/12\/2026/);
  await user.clear(input('Ngày khởi chiếu'));
  expect(input('Ngày khởi chiếu')).not.toHaveAccessibleDescription();
  expect(input('Slug')).toHaveValue(movie.slug);
  await user.click(button('Lưu thay đổi'));
  await screen.findByText('Đã về danh sách');
  expect(writes()).toEqual([
    ['/movies/' + movie.id, { method: 'PATCH', body: expect.any(String) }],
  ]);
  expect(JSON.parse(writes()[0][1].body)).toEqual({
    title: 'Phim cũ 2',
    director: null,
    releaseDate: null,
  });
  expect(router.state.location.search).toBe('?page=2&status=all');
  const updated = { ...movie, title: 'Phim cũ 2' };
  apiFetch.mockImplementation(async (path) => ({
    data: path.startsWith('/movies/by-slug/') ? updated : [updated],
  }));
  expect((await client.fetchQuery(detail)).data.title).toBe(updated.title);
  for (const query of [results, suggestions]) {
    expect((await client.fetchQuery(query)).data[0].title).toBe(updated.title);
  }
});

it('yêu cầu phân loại tuổi khi đổi sang đang chiếu', async () => {
  const { user } = setup();
  await screen.findByDisplayValue(movie.title);
  await user.selectOptions(input('Trạng thái'), 'now_showing');
  await user.click(button('Lưu thay đổi'));
  expect(await screen.findByText('Phim đang chiếu cần phân loại tuổi')).toBeVisible();
  expect(writes()).toHaveLength(0);
  await user.selectOptions(input('Phân loại tuổi'), 'T16');
  await user.click(button('Lưu thay đổi'));
  await screen.findByText('Đã về danh sách');
  expect(JSON.parse(writes()[0][1].body)).toEqual({ status: 'now_showing', ageRating: 'T16' });
});

it.each([
  [{ status: 409, code: 'SLUG_EXISTS' }, 'Slug đã tồn tại. Vui lòng chọn slug khác.'],
  [
    { status: 422, details: { fieldErrors: { genreIds: ['Thể loại không còn tồn tại'] } } },
    'Thể loại không còn tồn tại',
  ],
  [{ status: 500 }, 'Không thể kết nối hoặc xử lý yêu cầu. Vui lòng thử lại.'],
])('giữ dữ liệu sau khi server trả lỗi %o', async (error, message) => {
  const { user } = setup();
  await screen.findByDisplayValue(movie.title);
  await user.type(input('Slug'), '-moi');
  apiFetch.mockRejectedValueOnce(error);
  await user.click(button('Lưu thay đổi'));
  expect(await screen.findByText(message)).toBeVisible();
  expect(input('Slug')).toHaveValue('slug-cu-moi');
  expect(button('Lưu thay đổi')).toBeEnabled();
  if (error.status === 409) expect(input('Slug')).toHaveFocus();
  if (error.status === 422) {
    expect(input('Hài')).toHaveFocus();
    expect(input('Hài')).toHaveAccessibleDescription(message);
  }
});

it('không PATCH khi không đổi gì', async () => {
  const { user } = setup();
  await screen.findByDisplayValue(movie.title);
  await user.click(button('Lưu thay đổi'));
  await screen.findByText('Đã về danh sách');
  expect(writes()).toHaveLength(0);
});

it('mở URL sửa phim không tồn tại và quay về danh sách', async () => {
  apiFetch.mockImplementation(async (path) => {
    if (path.startsWith('/movies/')) throw { status: 404 };
    return { data: genres, pagination: { totalPages: 1 } };
  });
  const { user, router } = setup();
  await screen.findByText('Phim không còn tồn tại. Vui lòng kiểm tra lại danh sách.');
  await user.click(button('Về danh sách phim'));
  await waitFor(() => expect(router.state.location.pathname).toBe(list));
});
