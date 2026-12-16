import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../lib/apiClient';
import MovieListPage from '../pages/MovieListPage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));

function renderList(path) {
  const router = createMemoryRouter([{ path: '/movies', element: <MovieListPage /> }], { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return router;
}

describe('MovieListPage search', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({ data: [], pagination: { total: 0, totalPages: 0 } });
  });

  it.each([
    ['a'.repeat(101), 'Từ khóa không được vượt quá 100 ký tự.'],
    ['', 'Từ khóa không hợp lệ.'],
  ])('preserves an invalid URL keyword and only loads results after it is cleared', async (q, error) => {
    renderList(`/movies?status=all&q=${q}`);
    const input = screen.getByRole('combobox', { name: 'Bạn muốn xem phim gì?' });
    expect(input).toHaveValue(q);
    expect(input).toHaveAccessibleDescription(error);
    expect(apiFetch.mock.calls.map(([path]) => path)).toEqual(['/genres?page=1&pageSize=100']);
    expect(screen.queryByText(/Đang tải danh sách|phim phù hợp/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    expect(input).toHaveValue('');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(await screen.findByText('0 phim phù hợp')).toBeInTheDocument();
  });

  it('keeps input focus on submit and syncs Back, Forward and filter reset', async () => {
    const user = userEvent.setup();
    const router = renderList('/movies?q=Dune');
    const input = screen.getByRole('combobox', { name: 'Bạn muốn xem phim gì?' });
    expect(input).toHaveValue('Dune');
    await user.clear(input);
    await user.type(input, 'Mickey{Enter}');
    expect(input).toHaveFocus();
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('Mickey');

    await act(() => router.navigate(-1));
    expect(input).toHaveValue('Dune');
    await act(() => router.navigate(1));
    expect(input).toHaveValue('Mickey');

    await user.type(input, ' bản nháp');
    await user.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    expect(input).toHaveValue('');
    expect(new URLSearchParams(router.state.location.search).has('q')).toBe(false);
  });

  it('restores the committed keyword when history changes only another filter', async () => {
    const user = userEvent.setup();
    const router = renderList('/movies?q=Dune&status=all');
    const input = screen.getByRole('combobox', { name: 'Bạn muốn xem phim gì?' });
    await user.type(input, ' bản nháp');
    await user.click(screen.getByRole('button', { name: 'Sắp chiếu' }));
    expect(input).toHaveValue('Dune bản nháp');

    await act(() => router.navigate(-1));
    expect(input).toHaveValue('Dune');
  });
});
