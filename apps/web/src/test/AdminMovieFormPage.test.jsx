import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { movieDetailOptions, movieListOptions, movieSuggestOptions } from '../lib/catalogApi';
import { preparePoster } from '../lib/preparePoster';
import { apiFetch } from '../lib/apiClient';
import AdminMovieFormPage from '../pages/admin/AdminMovieFormPage';

vi.mock('react-easy-crop', () => ({
  default: ({ onCropAreaChange, aspect }) => (
    <button
      type="button"
      onClick={() =>
        onCropAreaChange({}, { x: 500, y: 0, width: Math.round(750 * aspect), height: 750 })
      }
    >
      Chọn vùng thử
    </button>
  ),
}));

vi.mock('../lib/preparePoster', () => ({ preparePoster: vi.fn() }));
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

afterEach(() => vi.unstubAllGlobals());

async function chooseCrop(user) {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:poster');
      static revokeObjectURL = vi.fn();
    },
  );
  await user.upload(input('Tệp poster'), image);
  await user.click(await screen.findByRole('button', { name: 'Chọn vùng thử' }));
  expect(preparePoster).not.toHaveBeenCalled();
  await user.click(button('Áp dụng'));
}

beforeEach(() => {
  preparePoster.mockReset();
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
    { status: 409, code: 'MOVIE_HAS_ACTIVE_SHOWTIMES' },
    'Chưa thể kết thúc phim vì vẫn còn suất chiếu chưa kết thúc.',
  ],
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
  if (error.code === 'SLUG_EXISTS') expect(input('Slug')).toHaveFocus();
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

const image = new File(['image'], 'poster.jpg', { type: 'image/jpeg' });
const encoded = { image: 'YWJj', mimeType: 'image/webp' };
const posterPath = '/movies/' + movie.id + '/poster';

it('chỉ thay poster, không PATCH rỗng và làm mới ảnh trên trang khách', async () => {
  const { user, client } = setup();
  await screen.findByDisplayValue(movie.title);
  const keys = [
    movieDetailOptions(movie.slug),
    movieListOptions({}),
    movieSuggestOptions({ q: 'phim' }),
  ];
  for (const { queryKey } of keys) client.setQueryData(queryKey, { data: [] });
  const showtime = ['showtimes', 'demo'];
  const seats = [...showtime, 'seats'];
  client.setQueryData(showtime, {});
  client.setQueryData(seats, {});
  preparePoster.mockResolvedValueOnce(encoded);
  await chooseCrop(user);
  const preview = await screen.findByAltText('Xem trước poster mới');
  expect(preview).toBeVisible();
  expect(preparePoster).toHaveBeenCalledWith(image, { x: 500, y: 0, width: 500, height: 750 });
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:poster');
  await user.click(button('Cắt lại'));
  await screen.findByRole('dialog');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(preview).toBeVisible();
  expect(preparePoster).toHaveBeenCalledTimes(1);
  expect(writes()).toHaveLength(0);
  await user.click(button('Lưu thay đổi'));
  await screen.findByText('Đã về danh sách');
  expect(writes()).toEqual([[posterPath, { method: 'PUT', body: JSON.stringify(encoded) }]]);
  expect(client.getQueryState(showtime).isInvalidated).toBe(true);
  expect(client.getQueryState(seats).isInvalidated).toBe(false);
  for (const { queryKey } of keys) expect(client.getQueryState(queryKey).isInvalidated).toBe(true);
});

it('chờ xác nhận và cho hoàn tác trước khi gỡ poster khi lưu', async () => {
  const { user } = setup();
  await screen.findByDisplayValue(movie.title);
  await user.click(button('Gỡ ảnh'));
  await user.click(button('Gỡ khi lưu'));
  await user.click(button('Hoàn tác'));
  expect(screen.getByRole('img')).toHaveAttribute('src', movie.posterUrl);
  await user.click(button('Gỡ ảnh'));
  await user.click(button('Gỡ khi lưu'));
  expect(writes()).toHaveLength(0);
  await user.click(button('Lưu thay đổi'));
  await screen.findByText('Đã về danh sách');
  expect(writes()).toEqual([[posterPath, { method: 'DELETE', body: undefined }]]);
});

it('giữ ảnh cũ và chặn lưu khi ảnh không đọc được', async () => {
  const { user } = setup();
  await screen.findByDisplayValue(movie.title);
  preparePoster.mockRejectedValueOnce(new Error('Không đọc được ảnh.'));
  await chooseCrop(user);
  expect(await screen.findByText('Không đọc được ảnh.')).toBeVisible();
  await user.click(button('Lưu thay đổi'));
  await waitFor(() => expect(button('Thay ảnh')).toHaveFocus());
  expect(screen.getByRole('img')).toHaveAttribute('src', movie.posterUrl);
  expect(writes()).toHaveLength(0);
});

it('thử lại poster bằng ID vừa tạo sau lỗi 502, không tạo phim lần hai', async () => {
  const { user } = setup(list + '/new');
  await screen.findByText('Thông tin phim');
  await user.type(input('Tên phim'), 'Phim mới');
  await user.type(input('Thời lượng'), '100');
  await user.click(input('Hài'));
  preparePoster.mockResolvedValueOnce(encoded);
  await chooseCrop(user);
  await screen.findByAltText('Xem trước poster mới');
  apiFetch.mockResolvedValueOnce({ data: movie }).mockRejectedValueOnce({ status: 502 });
  await user.click(button('Thêm phim'));
  expect(await screen.findByText(/Thông tin phim đã lưu/)).toBeVisible();
  await user.click(button('Thử lại'));
  await screen.findByText('Đã về danh sách');
  expect(writes().map(([url, options]) => [url, options.method])).toEqual([
    ['/movies', 'POST'],
    [posterPath, 'PUT'],
    [posterPath, 'PUT'],
  ]);
});
