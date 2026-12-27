import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { genreListOptions, movieDetailOptions, movieListOptions } from '../lib/catalogApi';
import { apiFetch } from '../lib/apiClient';
import { genrePageOptions } from '../lib/adminCatalogApi';
import AdminLayout from '../layouts/AdminLayout';
import { createAdminGenresRoute } from '../routes/adminGenresData';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('../contexts/AuthContext', () => ({
  useOptionalAuth: () => ({ user: { role: 'admin' } }),
}));

const genre = { id: '00000000-0000-4000-8000-000000000001', name: 'Hài', slug: 'comedy' };
const list = { data: [genre], pagination: { total: 1, totalPages: 1 } };
const empty = { data: [], pagination: { total: 0, totalPages: 0 } };
const button = (name) => screen.getByRole('button', { name });
const nameInput = () => screen.getByRole('textbox', { name: 'Tên thể loại' });
const slugInput = () => screen.getByRole('textbox', { name: 'Slug' });

function setup(startPath = '/admin/genres') {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: false } },
  });
  const router = createMemoryRouter(
    [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { path: 'movies', element: <h1>Quản lý phim</h1> },
          { path: 'combos', element: <h1>Quản lý combo</h1> },
          createAdminGenresRoute(client),
        ],
      },
    ],
    { initialEntries: [startPath] },
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), router, client };
}

beforeEach(() => apiFetch.mockReset().mockResolvedValue(list));

it('báo đang tải từ menu, bỏ điều hướng vẫn giữ GET dùng chung và không mở nhầm trang', async () => {
  const pending = Promise.withResolvers();
  apiFetch.mockReturnValueOnce(pending.promise);
  const { user, client, router } = setup('/admin/movies');
  await user.click(screen.getByRole('link', { name: 'Thể loại' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Đang tải thể loại');
  expect(screen.getByText('Quản lý phim')).toBeVisible();

  expect(apiFetch).toHaveBeenCalledTimes(1);
  const shared = client.ensureQueryData(genrePageOptions(1, 10));
  await user.click(screen.getByRole('link', { name: 'Combo' }));
  await screen.findByText('Quản lý combo');
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  pending.resolve(list);
  await expect(shared).resolves.toEqual(list);
  expect(router.state.location.pathname).toBe('/admin/combos');
  await user.click(screen.getByRole('link', { name: 'Thể loại' }));
  expect(await screen.findByText('Hài')).toBeVisible();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(apiFetch).toHaveBeenCalledTimes(1);
});

it('hiển thị trạng thái tải rồi danh sách trống', async () => {
  const pending = Promise.withResolvers();
  apiFetch.mockReturnValueOnce(pending.promise);
  const { router } = setup();
  // The page module is ready, but the loader still has no data.
  await import('../pages/admin/AdminGenresPage');
  expect(router.state.initialized).toBe(false);
  expect(screen.queryByRole('heading', { name: 'Quản lý thể loại' })).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Đang tải thể loại');
  pending.resolve(empty);
  expect(await screen.findByText('Chưa có thể loại nào.')).toBeVisible();
  expect(apiFetch).toHaveBeenCalledTimes(1);
});

it.each([
  ['tab=list', 1, 10],
  ['page=abc&pageSize=5', 1, 5],
  ['page=2&pageSize=101', 2, 10],
])(
  'dùng giá trị mặc định riêng cho từng tham số phân trang bị thiếu hoặc sai (%s)',
  async (search, page, pageSize) => {
    const { router } = setup(`/admin/genres?${search}`);
    await screen.findByText('Hài');
    expect(apiFetch).toHaveBeenCalledExactlyOnceWith(
      `/genres?page=${page}&pageSize=${pageSize}`,
      expect.anything(),
    );
    expect(router.state.location.search).toBe(`?${search}`);
  },
);

it('mở trực tiếp trang 2, loader tải trước khi render và dùng lại cache khi quay về', async () => {
  apiFetch.mockResolvedValue({ data: [genre], pagination: { total: 2, totalPages: 2 } });
  const { user } = setup('/admin/genres?page=2&pageSize=1');
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith('/genres?page=2&pageSize=1', expect.anything()),
  );
  await user.click(await screen.findByRole('button', { name: 'Trang trước' }));
  await screen.findByText('Trang 1 / 2');
  await user.click(button('Trang sau'));
  await screen.findByText('Trang 2 / 2');
  expect(apiFetch).toHaveBeenCalledTimes(2);
});

it('cho phép thử lại khi tải lỗi', async () => {
  apiFetch.mockRejectedValueOnce(new Error('offline'));
  const { user } = setup();
  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể kết nối');
  expect(screen.queryByRole('button', { name: 'Thêm thể loại' })).not.toBeInTheDocument();
  await user.click(await screen.findByText('Thử lại'));
  expect(await screen.findByText('Hài')).toBeVisible();
  expect(apiFetch).toHaveBeenCalledTimes(2);
});

it('phân trang theo URL, giữ các tham số khác', async () => {
  const next = Promise.withResolvers();
  const first = { data: [genre], pagination: { total: 2, totalPages: 2 } };
  apiFetch.mockResolvedValueOnce(first).mockReturnValueOnce(next.promise);
  const { user, router } = setup('/admin/genres?pageSize=1&tab=list');
  await screen.findByText('Hài');
  expect(button('Trang trước')).toBeDisabled();
  await user.click(button('Trang sau'));
  expect(await screen.findByRole('status')).toHaveTextContent('Đang tải thể loại');
  expect(screen.getByText('Hài')).toBeVisible();
  next.resolve({ ...first, data: [{ ...genre, name: 'Tâm lý', slug: 'drama' }] });
  await screen.findByText('Trang 2 / 2');
  expect(screen.getByText('Tâm lý')).toBeVisible();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(router.state.location.search).toBe('?pageSize=1&tab=list&page=2');
  expect(apiFetch.mock.lastCall[0]).toBe('/genres?page=2&pageSize=1');
  expect(apiFetch).toHaveBeenCalledTimes(2);
  expect(button('Trang sau')).toBeDisabled();
});

it('trả focus về nút sửa thể loại khi đóng bằng Escape', async () => {
  const { user } = setup();
  const edit = await screen.findByRole('button', { name: 'Sửa Hài' });
  edit.focus();
  await user.keyboard('{Enter}');
  expect(nameInput()).toHaveFocus();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(edit).toHaveFocus());
  expect(apiFetch).toHaveBeenCalledTimes(1);
});

it('không gửi form trống hoặc slug sai', async () => {
  const { user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Thêm thể loại' }));
  await user.click(button('Thêm mới'));
  expect(nameInput()).toHaveFocus();
  expect(slugInput()).toHaveAttribute('aria-invalid', 'true');
  await user.type(nameInput(), 'Hành động');
  expect(slugInput()).toHaveValue('');
  await user.type(slugInput(), '!');
  await user.click(button('Thêm mới'));
  expect(await screen.findByText('Slug không hợp lệ')).toBeVisible();
  expect(apiFetch).toHaveBeenCalledTimes(1);
});

it('giữ slug tự nhập, POST đúng dữ liệu rồi tải lại danh sách', async () => {
  apiFetch.mockResolvedValueOnce(empty).mockResolvedValueOnce({ data: genre });
  const { user, client, router } = setup('/admin/genres?pageSize=10&tab=list');
  client.setQueryData(genreListOptions().queryKey, []);
  const movieKey = movieListOptions({}).queryKey;
  client.setQueryData(movieKey, {});
  await user.click(await screen.findByRole('button', { name: 'Thêm thể loại' }));
  await user.type(slugInput(), 'comedy');
  await user.type(nameInput(), ' Hài ');
  await user.click(button('Thêm mới'));
  expect(await screen.findByText('Hài')).toBeVisible();
  expect(apiFetch).toHaveBeenNthCalledWith(2, '/genres', {
    method: 'POST',
    body: JSON.stringify({ name: 'Hài', slug: 'comedy' }),
  });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(router.state.location.search).toBe('?pageSize=10&tab=list');
  expect(apiFetch).toHaveBeenCalledTimes(3);
  expect(client.getQueryState(movieKey).isInvalidated).toBe(false);
  expect(client.getQueryState(genreListOptions().queryKey).isInvalidated).toBe(true);
});

it('chỉ PATCH tên đã sửa và làm mới dữ liệu phim liên quan', async () => {
  const updated = { ...genre, name: 'Hài hước' };
  apiFetch
    .mockResolvedValueOnce(list)
    .mockResolvedValueOnce({ data: updated })
    .mockResolvedValueOnce({ ...list, data: [updated] });
  const { user, client } = setup();
  const queries = [
    genreListOptions(),
    movieListOptions({ genreId: genre.id }),
    movieDetailOptions('demo'),
  ];
  for (const query of queries) client.setQueryData(query.queryKey, {});
  await user.click(await screen.findByRole('button', { name: 'Sửa Hài' }));
  expect(nameInput()).toHaveValue('Hài');
  await user.type(nameInput(), ' hước');
  expect(slugInput()).toHaveValue('comedy');
  await user.click(button('Lưu thay đổi'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(await screen.findByText('Hài hước')).toBeVisible();
  expect(apiFetch).toHaveBeenCalledTimes(3);
  expect(apiFetch).toHaveBeenNthCalledWith(2, '/genres/' + genre.id, {
    method: 'PATCH',
    body: JSON.stringify({ name: 'Hài hước' }),
  });
  for (const query of queries)
    expect(client.getQueryState(query.queryKey).isInvalidated).toBe(true);
});

it.each([
  [{ status: 409, code: 'SLUG_EXISTS' }, 'Slug đã tồn tại. Vui lòng chọn slug khác.'],
  [{ status: 422, details: { fieldErrors: { slug: ['Kiểm tra slug'] } } }, 'Kiểm tra slug'],
  [{ status: 403 }, 'Bạn không có quyền quản lý thể loại.'],
])('giữ dữ liệu sau lỗi %o', async (error, message) => {
  apiFetch.mockResolvedValueOnce(list).mockRejectedValueOnce(error);
  const { user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Thêm thể loại' }));
  await user.type(nameInput(), 'Tâm lý');
  await user.type(slugInput(), 'drama');
  await user.click(button('Thêm mới'));
  expect(await screen.findByText(message)).toBeVisible();
  expect(nameInput()).toHaveValue('Tâm lý');
  expect(slugInput()).toHaveValue('drama');
  if (error.status === 409 || error.status === 422) expect(slugInput()).toHaveFocus();
  expect(apiFetch).toHaveBeenCalledTimes(2);
});

it('giữ tên sau PATCH lỗi, cho sửa và gửi lại ngay trong cùng dialog', async () => {
  const updated = { ...genre, name: 'Hài mới' };
  apiFetch
    .mockResolvedValueOnce(list)
    .mockRejectedValueOnce({ status: 422, details: { fieldErrors: { name: ['Tên trùng'] } } })
    .mockResolvedValueOnce({ data: updated })
    .mockResolvedValueOnce({ ...list, data: [updated] });
  const { user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Sửa Hài' }));
  await user.type(nameInput(), ' cũ');
  await user.click(button('Lưu thay đổi'));
  expect(await screen.findByText('Tên trùng')).toBeVisible();
  expect(nameInput()).toHaveValue('Hài cũ');
  expect(nameInput()).toHaveFocus();
  await user.clear(nameInput());
  await user.type(nameInput(), updated.name);
  await user.click(button('Lưu thay đổi'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText(updated.name)).toBeVisible();
  expect(apiFetch).toHaveBeenCalledTimes(4);
});

it('khóa nút lưu trong lúc gửi', async () => {
  apiFetch.mockResolvedValueOnce(list).mockImplementationOnce(() => new Promise(() => {}));
  const { user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Thêm thể loại' }));
  await user.type(nameInput(), 'Tâm lý');
  await user.type(slugInput(), 'drama');
  await user.dblClick(button('Thêm mới'));
  expect(button('Đang lưu…')).toBeDisabled();
  expect(apiFetch).toHaveBeenCalledTimes(2);
});

it('hủy xóa không gửi yêu cầu, xác nhận xóa báo lỗi khi còn phim', async () => {
  apiFetch
    .mockResolvedValueOnce(list)
    .mockRejectedValueOnce({ status: 409, code: 'RESOURCE_IN_USE' });
  const { user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Xóa Hài' }));
  await user.click(button('Hủy'));
  expect(apiFetch).toHaveBeenCalledTimes(1);
  await user.click(button('Xóa Hài'));
  await user.click(button('Xóa thể loại'));
  expect(await screen.findByText(/Có phim đang sử dụng/)).toBeVisible();
  expect(button('Hủy')).toHaveFocus();
  expect(apiFetch).toHaveBeenCalledTimes(2);
});

it('DELETE gặp 404 làm mới danh sách và trả focus về nút thêm khi dòng đã mất', async () => {
  apiFetch
    .mockResolvedValueOnce(list)
    .mockRejectedValueOnce({ status: 404 })
    .mockResolvedValueOnce(empty);
  const { user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Xóa Hài' }));
  await user.click(button('Xóa thể loại'));
  expect(await screen.findByText(/Thể loại này không còn tồn tại/)).toBeVisible();
  await user.click(button('Hủy'));
  expect(await screen.findByText('Chưa có thể loại nào.')).toBeVisible();
  await waitFor(() => expect(button('Thêm thể loại')).toHaveFocus());
  expect(apiFetch).toHaveBeenCalledTimes(3);
});

it('xóa dòng cuối và có thể quay về trang còn dữ liệu', async () => {
  apiFetch
    .mockResolvedValueOnce({ data: [genre], pagination: { total: 2, totalPages: 2 } })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...empty, pagination: list.pagination });
  const { user, client, router } = setup('/admin/genres?page=2&pageSize=1');
  client.setQueryData(genreListOptions().queryKey, [genre]);
  const movieKey = movieDetailOptions('demo').queryKey;
  client.setQueryData(movieKey, {});
  await user.click(await screen.findByRole('button', { name: 'Xóa Hài' }));
  await user.click(button('Xóa thể loại'));
  const back = await screen.findByRole('button', { name: 'Về trang 1' });
  expect(router.state.location.search).toBe('?page=2&pageSize=1');
  expect(apiFetch).toHaveBeenCalledTimes(3);
  expect(client.getQueryState(movieKey).isInvalidated).toBe(true);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  await user.click(back);
  expect(client.getQueryState(genreListOptions().queryKey).isInvalidated).toBe(true);
  expect(apiFetch).toHaveBeenNthCalledWith(
    2,
    '/genres/' + genre.id,
    expect.objectContaining({ method: 'DELETE' }),
  );
  expect(await screen.findByText('Trang 1 / 1')).toBeVisible();
});
