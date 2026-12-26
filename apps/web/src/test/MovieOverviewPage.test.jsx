import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { trailerEmbedUrl } from '../lib/trailer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MovieOverviewPage from '../pages/MovieOverviewPage';
import { movieDetailOptions } from '../lib/catalogApi';
import { apiFetch } from '../lib/apiClient';

vi.mock('../lib/apiClient', () => ({
  apiFetch: vi.fn(),
}));

beforeEach(() => {
  apiFetch.mockResolvedValue({ data: [] });
});

const movie = {
  id: 'movie-1', slug: 'dune-phan-hai', title: 'Dune: Phần Hai',
  originalTitle: 'Dune: Part Two', status: 'now_showing', ageRating: 'T16',
  releaseDate: '2026-12-04', durationMinutes: 166,
  description: 'Câu chuyện trên hành tinh sa mạc.', director: 'Denis Villeneuve',
  castMembers: 'Timothée Chalamet, Zendaya', country: 'Mỹ',
  genres: [{ name: 'Khoa học viễn tưởng' }],
  posterUrl: '/images/movies/dune-phan-hai.svg', trailerUrl: null,
};

function renderOverview(overrides = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(movieDetailOptions(movie.slug).queryKey, { data: { ...movie, ...overrides } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/movies/${movie.slug}`]}><Routes><Route path="/movies/:slug" element={<MovieOverviewPage />} /></Routes></MemoryRouter></QueryClientProvider>);
}

describe('MovieOverviewPage', () => {
  it('displays movie information without duplicating genres', () => {
    renderOverview();
    expect(screen.getByRole('heading', { name: movie.title, level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText('Khoa học viễn tưởng')).toHaveLength(1);
    expect(screen.getByText(movie.description)).toBeInTheDocument();
    expect(screen.getByText(movie.director)).toBeInTheDocument();
    expect(screen.getByText(movie.castMembers)).toBeInTheDocument();
    expect(screen.getByText('Khởi chiếu', { exact: false })).toHaveTextContent('04/12/2026');
    expect(screen.getByText('Phim dành cho khán giả từ đủ 16 tuổi.')).toBeInTheDocument();
  });
  it('groups the synopsis and production information with the movie, outside the schedule', () => {
    renderOverview();
    const overview = screen.getByRole('region', { name: movie.title });
    const synopsis = within(overview).getByRole('region', { name: 'Nội dung phim' });
    expect(within(synopsis).getByText(movie.description)).toBeInTheDocument();
    expect(within(synopsis).getByText(movie.director)).toBeInTheDocument();
    expect(within(synopsis).getByText(movie.castMembers)).toBeInTheDocument();
    expect(within(synopsis).getByText(movie.country)).toBeInTheDocument();
    expect(overview).not.toContainElement(screen.getByRole('region', { name: 'Lịch chiếu' }));
  });
  it('preserves the schedule integration anchor and hides missing trailers', async () => {
    renderOverview();
    expect(screen.queryByRole('link', { name: 'Chọn suất chiếu' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chọn suất chiếu' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Lịch chiếu' })).toHaveAttribute('id', 'lich-chieu');
    expect(
      await screen.findByText('Thông tin suất chiếu đang được cập nhật.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xem trailer/ })).not.toBeInTheDocument();
  });
  it('groups the age classification and its explanation in the same row', () => {
    renderOverview();
    const rating = screen.getByText('T16', { exact: true });
    expect(within(rating.parentElement).getByText('Phim dành cho khán giả từ đủ 16 tuổi.')).toBeInTheDocument();
  });
  it('mounts the trailer player only when the detail dialog is open', async () => {
    const user = userEvent.setup();
    const trailerUrl = 'https://www.youtube.com/watch?v=Way9Dexny3w';
    renderOverview({ trailerUrl });
    expect(screen.queryByTitle(`Trailer ${movie.title}`)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `Xem trailer ${movie.title}` }));
    expect(await screen.findByTitle(`Trailer ${movie.title}`)).toHaveAttribute('src', trailerEmbedUrl(trailerUrl));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTitle(`Trailer ${movie.title}`)).not.toBeInTheDocument());
  });
  it('uses meaningful fallbacks without inventing missing information', () => {
    renderOverview({ ageRating: null, description: null, director: null, castMembers: null, country: null, releaseDate: null });
    expect(screen.getByText('Nội dung đang được cập nhật.')).toBeInTheDocument();
    expect(screen.getAllByText('Chưa cập nhật')).toHaveLength(3);
    expect(screen.queryByText(/Phim dành cho khán giả/)).not.toBeInTheDocument();
  });

  it('passes movieId, pageSize and timeSlot to /showtimes and clears loading cleanly when date is cleared', async () => {
    const user = userEvent.setup();
    renderOverview();

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalled();
    });
    const firstCallPath = apiFetch.mock.calls[0][0];
    expect(firstCallPath).toContain(`movieId=${movie.id}`);
    expect(firstCallPath).toContain('pageSize=100');

    // Chọn khung giờ tối -> gọi API kèm timeSlot=evening
    await user.selectOptions(screen.getByLabelText(/Khung giờ/), 'evening');
    await waitFor(() => {
      expect(apiFetch.mock.calls.some(([url]) => url.includes('timeSlot=evening'))).toBe(true);
    });

    // Xóa trắng ngày -> KHÔNG bị kẹt "Đang tải suất chiếu..."
    const dateInput = screen.getByLabelText(/Ngày chiếu/);
    await user.clear(dateInput);
    expect(screen.queryByText('Đang tải suất chiếu...')).not.toBeInTheDocument();
    expect(screen.getByText('Vui lòng chọn ngày chiếu để xem lịch chiếu.')).toBeInTheDocument();
  });
});
