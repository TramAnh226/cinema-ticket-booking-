import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MovieSearch } from '../components/catalog/MovieSearch';
import { apiFetch } from '../lib/apiClient';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));

function renderSearch(onSearch, onSelectMovie) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MovieSearch onSearch={onSearch} onSelectMovie={onSelectMovie} /></QueryClientProvider>);
}

describe('MovieSearch', () => {
  beforeEach(() => { vi.resetAllMocks(); });
  it('keeps a visible search label independent of the placeholder', () => {
    renderSearch(vi.fn());
    const input = screen.getByRole('combobox', { name: 'Bạn muốn xem phim gì?' });
    expect(screen.getByText('Bạn muốn xem phim gì?')).toBeVisible();
    expect(input).toHaveAttribute('placeholder', 'Tên phim…');
  });
  it.each(['Enter', 'Tìm phim'])('submits a typed title using %s without waiting for suggestions', async (action) => {
    apiFetch.mockResolvedValue({ data: [] });
    const user = userEvent.setup();
    const onSearch = vi.fn();
    renderSearch(onSearch);
    await user.type(screen.getByRole('combobox', { name: 'Bạn muốn xem phim gì?' }), ' Dune ');
    if (action === 'Enter') await user.keyboard('{Enter}');
    else await user.click(screen.getByRole('button', { name: 'Tìm phim' }));
    expect(onSearch).toHaveBeenCalledWith('Dune');
  });
  it.each([
    ['Enter', 'a'.repeat(101), 'Từ khóa không được vượt quá 100 ký tự.'],
    ['Tìm phim', '\u0301\u0301', 'Từ khóa không hợp lệ.'],
  ])('keeps invalid input and announces its error when submitting with %s', async (action, value, message) => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    renderSearch(onSearch);
    const input = screen.getByRole('combobox');
    await user.click(input);
    fireEvent.change(input, { target: { value } });
    if (action === 'Enter') await user.keyboard('{Enter}');
    else await user.click(screen.getByRole('button', { name: 'Tìm phim' }));

    expect(onSearch).not.toHaveBeenCalled();
    expect(apiFetch).not.toHaveBeenCalled();
    expect(input).toHaveValue(value);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(message);
    expect(screen.getByRole('alert')).toHaveTextContent(message);

    await user.clear(input);
    await user.type(input, 'A{Enter}');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(onSearch).toHaveBeenCalledExactlyOnceWith('A');
  });
  it('loads suggestions and opens the movie selected by keyboard using its slug', async () => {
    const movie = { id: 'movie-1', slug: 'dune-phan-hai', title: 'Dune: Phần Hai', status: 'now_showing' };
    apiFetch.mockResolvedValue({ data: [movie] });
    const user = userEvent.setup();
    const onSearch = vi.fn();
    const onSelectMovie = vi.fn();
    renderSearch(onSearch, onSelectMovie);
    const input = screen.getByRole('combobox', { name: 'Bạn muốn xem phim gì?' });
    await user.type(input, 'Dune');
    await screen.findByRole('option', { name: /Dune: Phần Hai/ });
    expect(apiFetch).toHaveBeenCalledWith('/movies/suggest?q=Dune&limit=8', expect.objectContaining({ skipAuthRefresh: true }));
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelectMovie).toHaveBeenCalledWith(movie);
    expect(onSearch).not.toHaveBeenCalled();
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });
  it('keeps manual search available when the suggestion request fails', async () => {
    apiFetch.mockRejectedValue(new Error('Network error'));
    const user = userEvent.setup();
    const onSearch = vi.fn();
    renderSearch(onSearch);
    const input = screen.getByRole('combobox');
    await user.type(input, 'Dune');
    expect(await screen.findByText(/Không tải được gợi ý/)).toBeInTheDocument();
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
    await user.keyboard('{Enter}');
    expect(onSearch).toHaveBeenCalledWith('Dune');
  });
});
