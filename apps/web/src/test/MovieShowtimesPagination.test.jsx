import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovieShowtimes } from '@/components/MovieShowtimes';
import { apiFetch } from '@/lib/apiClient';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
}));

const FIXED_SYSTEM_TIME = new Date('2026-12-25T02:00:00.000Z');
const DEFAULT_DATE = '2026-12-25';

const MOVIE = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'dao-pho-va-piano',
  title: 'Đào, Phở và Piano',
};

const CINEMA_1 = '22222222-2222-4222-8222-222222222221';
const CINEMA_2 = '22222222-2222-4222-8222-222222222222';

function makeShowtime(index, overrides = {}) {
  const num = String(index).padStart(12, '0');
  // Spread timestamps between 09:00 and 17:15 VN on 2026-12-25
  const startMs = Date.parse('2026-12-25T02:00:00.000Z') + index * 5 * 60_000;
  return {
    id: `33333333-3333-4333-8333-${num}`,
    movieId: MOVIE.id,
    cinemaId: CINEMA_1,
    cinemaName: 'Cinema Quận 1',
    cinemaAddress: '123 Lê Lợi',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444441',
    screenName: `Phòng ${(index % 5) + 1}`,
    format: '2D',
    startsAt: new Date(startMs).toISOString(),
    endsAt: new Date(startMs + 2 * 60 * 60_000).toISOString(),
    status: 'on_sale',
    ...overrides,
  };
}

function build101Showtimes() {
  const firstPage = Array.from({ length: 100 }, (_, index) => makeShowtime(index + 1));
  const lastShowtime = makeShowtime(101, {
    cinemaId: CINEMA_2,
    cinemaName: 'Cinema Thủ Đức',
    cinemaAddress: '456 Võ Văn Ngân',
    screenId: '44444444-4444-4444-8444-444444444499',
    screenName: 'Phòng IMAX',
    format: 'IMAX',
    startsAt: '2026-12-25T14:45:00.000Z', // 21:45 VN
    endsAt: '2026-12-25T16:45:00.000Z',
  });
  return { firstPage, lastShowtime };
}

function renderMovieShowtimes() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/movies/${MOVIE.slug}`]}>
        <Routes>
          <Route path="/movies/:slug" element={<MovieShowtimes movie={MOVIE} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('MovieShowtimes multi-page loading (>100 showtimes)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_SYSTEM_TIME);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads all pages when a movie has 101 showtimes and keeps the 101st showtime and its cinema/format filterable', async () => {
    const user = userEvent.setup();
    const { firstPage, lastShowtime } = build101Showtimes();

    apiFetch
      .mockResolvedValueOnce({
        data: firstPage,
        pagination: { page: 1, pageSize: 100, total: 101, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        data: [lastShowtime],
        pagination: { page: 2, pageSize: 100, total: 101, totalPages: 2 },
      });

    renderMovieShowtimes();

    const lastLink = await screen.findByRole('link', {
      name: /Chọn ghế lúc 21:45, IMAX, Phòng IMAX, Cinema Thủ Đức/i,
    });
    expect(lastLink).toHaveAttribute('href', `/showtimes/${lastShowtime.id}/seats`);
    expect(screen.getAllByRole('link')).toHaveLength(101);

    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(apiFetch.mock.calls[0][0]).toContain(`date=${DEFAULT_DATE}`);
    expect(apiFetch.mock.calls[0][0]).toContain(`movieId=${MOVIE.id}`);
    expect(apiFetch.mock.calls[0][0]).toContain('pageSize=100');
    expect(apiFetch.mock.calls[0][0]).not.toContain('page=2');
    expect(apiFetch.mock.calls[1][0]).toContain(`date=${DEFAULT_DATE}`);
    expect(apiFetch.mock.calls[1][0]).toContain(`movieId=${MOVIE.id}`);
    expect(apiFetch.mock.calls[1][0]).toContain('pageSize=100');
    expect(apiFetch.mock.calls[1][0]).toContain('page=2');
    expect(apiFetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
    expect(apiFetch.mock.calls[1][1]?.signal).toBeInstanceOf(AbortSignal);

    // Cinema and format from page 2 must be available in client-side filters
    const cinemaSelect = screen.getByLabelText(/Rạp chiếu/i);
    const formatSelect = screen.getByLabelText(/Định dạng/i);

    await user.selectOptions(cinemaSelect, CINEMA_2);
    await user.selectOptions(formatSelect, 'IMAX');

    expect(screen.getByRole('heading', { name: 'Cinema Thủ Đức' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Cinema Quận 1' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('21:45')).toBeInTheDocument();
  });

  it('forwards timeSlot across all pages and deduplicates overlapping showtimes between pages', async () => {
    const user = userEvent.setup();
    const { firstPage, lastShowtime } = build101Showtimes();
    const eveningFirstPage = firstPage.map((st, idx) => ({
      ...st,
      startsAt: new Date(Date.parse('2026-12-25T11:00:00.000Z') + idx * 60_000).toISOString(),
    }));

    apiFetch
      .mockResolvedValueOnce({
        data: [firstPage[0]],
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        data: eveningFirstPage,
        pagination: { page: 1, pageSize: 100, total: 101, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        // Includes boundary duplicate from page 1 + 101st showtime
        data: [eveningFirstPage[99], lastShowtime],
        pagination: { page: 2, pageSize: 100, total: 101, totalPages: 2 },
      });

    renderMovieShowtimes();
    await screen.findByRole('heading', { name: 'Cinema Quận 1' });

    await user.selectOptions(screen.getByLabelText(/Khung giờ/i), 'evening');

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledTimes(3);
    });
    expect(apiFetch.mock.calls[1][0]).toContain('timeSlot=evening');
    expect(apiFetch.mock.calls[2][0]).toContain('timeSlot=evening');
    expect(apiFetch.mock.calls[2][0]).toContain('page=2');

    expect(
      await screen.findByRole('link', {
        name: /Chọn ghế lúc 21:45, IMAX, Phòng IMAX, Cinema Thủ Đức/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(101);
  });

  it('shows error state if fetching page 2 fails instead of silently truncating, and recovers on Retry', async () => {
    const user = userEvent.setup();
    const { firstPage, lastShowtime } = build101Showtimes();

    apiFetch
      .mockResolvedValueOnce({
        data: firstPage,
        pagination: { page: 1, pageSize: 100, total: 101, totalPages: 2 },
      })
      .mockRejectedValueOnce(new Error('Page 2 failed'))
      .mockResolvedValueOnce({
        data: firstPage,
        pagination: { page: 1, pageSize: 100, total: 101, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        data: [lastShowtime],
        pagination: { page: 2, pageSize: 100, total: 101, totalPages: 2 },
      });

    renderMovieShowtimes();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không tải được lịch chiếu.');
    expect(screen.queryByRole('heading', { name: 'Cinema Quận 1' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(
      await screen.findByRole('link', {
        name: /Chọn ghế lúc 21:45, IMAX, Phòng IMAX, Cinema Thủ Đức/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(101);
  });
});
