import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { genreListOptions, movieDetailOptions, movieListOptions } from '../lib/catalogApi';
import { apiFetch } from '../lib/apiClient';
import AdminGenresPage from '../pages/admin/AdminGenresPage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));

const genre = { id: '00000000-0000-4000-8000-000000000001', name: 'Hài', slug: 'comedy' };
const list = { data: [genre], pagination: { total: 1, totalPages: 1 } };
const empty = { data: [], pagination: { total: 0, totalPages: 0 } };
const button = (name) => screen.getByRole('button', { name });
const nameInput = () => screen.getByRole('textbox', { name: 'Tên thể loại' });
const slugInput = () => screen.getByRole('textbox', { name: 'Slug' });

function setup(search = '') {
  const router = createMemoryRouter([{ path: '/admin/genres', element: <AdminGenresPage /> }], {
    initialEntries: ['/admin/genres' + search],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), router, client };
}

beforeEach(() => apiFetch.mockReset().mockResolvedValue(list));

it('hiển thị trạng thái tải rồi danh sách trống', async () => {
  apiFetch.mockResolvedValue(empty);
  setup();
  expect(screen.getByRole('status')).toBeInTheDocument();
  expect(await screen.findByText('Chưa có thể loại nào.')).toBeVisible();
});

it('cho phép thử lại khi tải lỗi', async () => {
  apiFetch.mockRejectedValueOnce(new Error('offline'));
  const { user } = setup();
  await user.click(await screen.findByText('Thử lại'));
  expect(await screen.findByText('Hài')).toBeVisible();
});

it('phân trang theo URL, giữ các tham số khác', async () => {
  apiFetch.mockResolvedValue({ data: [genre], pagination: { total: 2, totalPages: 2 } });
  const { user, router } = setup('?pageSize=1&tab=list');
  await screen.findByText('Hài');
  expect(button('Trang trước')).toBeDisabled();
  await user.click(button('Trang sau'));
  await screen.findByText('Trang 2 / 2');
  expect(router.state.location.search).toBe('?pageSize=1&tab=list&page=2');
  expect(apiFetch.mock.lastCall[0]).toBe('/genres?page=2&pageSize=1');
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
  await user.click(button('Thêm thể loại'));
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
  const { user, client } = setup();
  client.setQueryData(genreListOptions().queryKey, []);
  await user.click(button('Thêm thể loại'));
  await user.type(slugInput(), 'comedy');
  await user.type(nameInput(), ' Hài ');
  await user.click(button('Thêm mới'));
  expect(await screen.findByText('Hài')).toBeVisible();
  expect(apiFetch).toHaveBeenNthCalledWith(2, '/genres', {
    method: 'POST',
    body: JSON.stringify({ name: 'Hài', slug: 'comedy' }),
  });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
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
  await user.click(button('Thêm thể loại'));
  await user.type(nameInput(), 'Tâm lý');
  await user.type(slugInput(), 'drama');
  await user.click(button('Thêm mới'));
  expect(await screen.findByText(message)).toBeVisible();
  expect(nameInput()).toHaveValue('Tâm lý');
  expect(slugInput()).toHaveValue('drama');
});

it('khóa nút lưu trong lúc gửi', async () => {
  apiFetch.mockResolvedValueOnce(list).mockImplementationOnce(() => new Promise(() => {}));
  const { user } = setup();
  await user.click(button('Thêm thể loại'));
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
});

it('xóa dòng cuối và có thể quay về trang còn dữ liệu', async () => {
  apiFetch
    .mockResolvedValueOnce({ data: [genre], pagination: { total: 2, totalPages: 2 } })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...empty, pagination: list.pagination });
  const { user, client } = setup('?page=2&pageSize=1');
  client.setQueryData(genreListOptions().queryKey, [genre]);
  await user.click(await screen.findByRole('button', { name: 'Xóa Hài' }));
  await user.click(button('Xóa thể loại'));
  await user.click(await screen.findByRole('button', { name: 'Về trang 1' }));
  expect(client.getQueryState(genreListOptions().queryKey).isInvalidated).toBe(true);
  expect(apiFetch).toHaveBeenNthCalledWith(
    2,
    '/genres/' + genre.id,
    expect.objectContaining({ method: 'DELETE' }),
  );
  expect(await screen.findByText('Trang 1 / 1')).toBeVisible();
});
