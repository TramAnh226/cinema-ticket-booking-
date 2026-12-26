import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovieShowtimes } from '@/components/MovieShowtimes';
import { apiFetch } from '@/lib/apiClient';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
}));

const MOVIE = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'dao-pho-va-piano',
  title: 'Đào, Phở và Piano',
};

const CINEMA_1 = '22222222-2222-4222-8222-222222222221';
const CINEMA_2 = '22222222-2222-4222-8222-222222222222';

const SAMPLE_SHOWTIMES = [
  {
    id: '33333333-3333-4333-8333-333333333331',
    movieId: MOVIE.id,
    cinemaId: CINEMA_1,
    cinemaName: 'Cinema Quận 1',
    cinemaAddress: '123 Lê Lợi',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444441',
    screenName: 'Phòng 1',
    format: '2D',
    startsAt: '2026-12-25T03:00:00.000Z', // 10:00 VN
    endsAt: '2026-12-25T05:00:00.000Z',
    status: 'on_sale',
  },
  {
    id: '33333333-3333-4333-8333-333333333332',
    movieId: MOVIE.id,
    cinemaId: CINEMA_1,
    cinemaName: 'Cinema Quận 1',
    cinemaAddress: '123 Lê Lợi',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444442',
    screenName: 'Phòng 2',
    format: 'IMAX',
    startsAt: '2026-12-25T12:30:00.000Z', // 19:30 VN
    endsAt: '2026-12-25T14:30:00.000Z',
    status: 'on_sale',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    movieId: MOVIE.id,
    cinemaId: CINEMA_2,
    cinemaName: 'Cinema Thủ Đức',
    cinemaAddress: '456 Võ Văn Ngân',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444443',
    screenName: 'Phòng 3',
    format: '3D',
    startsAt: '2026-12-25T08:00:00.000Z', // 15:00 VN
    endsAt: '2026-12-25T10:00:00.000Z',
    status: 'on_sale',
  },
  {
    id: '33333333-3333-4333-8333-333333333339',
    movieId: '99999999-9999-4999-8999-999999999999', // different movie -> filtered out defensively
    cinemaId: CINEMA_2,
    cinemaName: 'Cinema Thủ Đức',
    cinemaAddress: '456 Võ Văn Ngân',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444444',
    screenName: 'Phòng Khác',
    format: '2D',
    startsAt: '2026-12-25T14:00:00.000Z',
    endsAt: '2026-12-25T16:00:00.000Z',
    status: 'on_sale',
  },
];

// Pin system clock to 2026-12-25 09:00+07:00 so getTodayVN() deterministically returns '2026-12-25'
const FIXED_SYSTEM_TIME = new Date('2026-12-25T02:00:00.000Z');
const DEFAULT_DATE = '2026-12-25';

const EVENING_DEC_25_SHOWTIMES = [
  SAMPLE_SHOWTIMES[1], // Cinema Quận 1, 19:30 VN (2026-12-25)
  {
    id: '33333333-3333-4333-8333-333333333334',
    movieId: MOVIE.id,
    cinemaId: CINEMA_2,
    cinemaName: 'Cinema Thủ Đức',
    cinemaAddress: '456 Võ Văn Ngân',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444443',
    screenName: 'Phòng 3',
    format: '2D',
    startsAt: '2026-12-25T13:30:00.000Z', // 20:30 VN (evening)
    endsAt: '2026-12-25T15:30:00.000Z',
    status: 'on_sale',
  },
];

const EVENING_DEC_26_SHOWTIMES = [
  {
    id: '33333333-3333-4333-8333-333333333335',
    movieId: MOVIE.id,
    cinemaId: CINEMA_1,
    cinemaName: 'Cinema Quận 1',
    cinemaAddress: '123 Lê Lợi',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444441',
    screenName: 'Phòng 1',
    format: '2D',
    startsAt: '2026-12-26T12:00:00.000Z', // 19:00 VN (evening)
    endsAt: '2026-12-26T14:00:00.000Z',
    status: 'on_sale',
  },
  {
    id: '33333333-3333-4333-8333-333333333336',
    movieId: MOVIE.id,
    cinemaId: CINEMA_2,
    cinemaName: 'Cinema Thủ Đức',
    cinemaAddress: '456 Võ Văn Ngân',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444443',
    screenName: 'Phòng 3',
    format: '3D',
    startsAt: '2026-12-26T13:15:00.000Z', // 20:15 VN (evening)
    endsAt: '2026-12-26T15:15:00.000Z',
    status: 'on_sale',
  },
];

const DEC_27_SHOWTIMES = [
  {
    id: '33333333-3333-4333-8333-333333333337',
    movieId: MOVIE.id,
    cinemaId: CINEMA_1,
    cinemaName: 'Cinema Quận 1',
    cinemaAddress: '123 Lê Lợi',
    cinemaCity: 'TP.HCM',
    screenId: '44444444-4444-4444-8444-444444444441',
    screenName: 'Phòng 1',
    format: '2D',
    startsAt: '2026-12-27T04:00:00.000Z', // 11:00 VN (2026-12-27)
    endsAt: '2026-12-27T06:00:00.000Z',
    status: 'on_sale',
  },
];

function SeatRouteProbe() {
  const { showtimeId } = useParams();
  const location = useLocation();
  return (
    <div data-testid="seat-route-probe">
      showtime:{showtimeId}|slug:{location.state?.movieSlug ?? 'none'}
    </div>
  );
}

function renderMovieShowtimes(movie = MOVIE) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/movies/${movie.slug}`]}>
        <Routes>
          <Route path="/movies/:slug" element={<MovieShowtimes movie={movie} />} />
          <Route path="/showtimes/:showtimeId/seats" element={<SeatRouteProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('MovieShowtimes component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_SYSTEM_TIME);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('requests showtimes with movieId and pageSize=100, groups by cinema, and excludes foreign movie items', async () => {
    apiFetch.mockResolvedValueOnce({ data: SAMPLE_SHOWTIMES });

    renderMovieShowtimes();

    expect(screen.getByText('Đang tải suất chiếu...')).toBeInTheDocument();

    expect(await screen.findByRole('heading', { name: 'Cinema Quận 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cinema Thủ Đức' })).toBeInTheDocument();
    expect(screen.getByText('10:00')).toBeInTheDocument();
    expect(screen.getByText('19:30')).toBeInTheDocument();
    expect(screen.getByText('15:00')).toBeInTheDocument();
    expect(screen.queryByText(/Phòng Khác/)).not.toBeInTheDocument();

    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [requestUrl] = apiFetch.mock.calls[0];
    expect(requestUrl).toContain(`date=${DEFAULT_DATE}`);
    expect(requestUrl).toContain(`movieId=${MOVIE.id}`);
    expect(requestUrl).toContain('pageSize=100');
    expect(requestUrl).not.toContain('timeSlot=');
  });

  it('filters showtimes by cinema and format and shows empty state when no session matches', async () => {
    const user = userEvent.setup();
    apiFetch.mockResolvedValueOnce({ data: SAMPLE_SHOWTIMES });

    renderMovieShowtimes();
    await screen.findByRole('heading', { name: 'Cinema Quận 1' });

    const cinemaSelect = screen.getByLabelText(/Rạp chiếu/i);
    const formatSelect = screen.getByLabelText(/Định dạng/i);

    await user.selectOptions(cinemaSelect, CINEMA_1);
    expect(screen.getByRole('heading', { name: 'Cinema Quận 1' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Cinema Thủ Đức' })).not.toBeInTheDocument();

    await user.selectOptions(formatSelect, 'IMAX');
    expect(screen.getByText('19:30')).toBeInTheDocument();
    expect(screen.queryByText('10:00')).not.toBeInTheDocument();

    await user.selectOptions(formatSelect, '3D');
    expect(screen.getByText('Thông tin suất chiếu đang được cập nhật.')).toBeInTheDocument();
  });

  it('fetches with timeSlot and date changes and resets the cinema filter', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_SHOWTIMES })
      .mockResolvedValueOnce({ data: EVENING_DEC_25_SHOWTIMES })
      .mockResolvedValueOnce({ data: EVENING_DEC_26_SHOWTIMES });

    renderMovieShowtimes();
    await screen.findByRole('heading', { name: 'Cinema Quận 1' });

    const cinemaSelect = screen.getByLabelText(/Rạp chiếu/i);
    const timeSlotSelect = screen.getByLabelText(/Khung giờ/i);
    const dateInput = screen.getByLabelText(/Ngày chiếu/i);

    expect(dateInput).toHaveValue(DEFAULT_DATE);

    await user.selectOptions(cinemaSelect, CINEMA_1);
    expect(cinemaSelect).toHaveValue(CINEMA_1);

    await user.selectOptions(timeSlotSelect, 'evening');

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledTimes(2);
    });
    expect(apiFetch.mock.calls[1][0]).toContain(`date=${DEFAULT_DATE}`);
    expect(apiFetch.mock.calls[1][0]).toContain('timeSlot=evening');
    expect(cinemaSelect).toHaveValue('');
    expect(screen.getByText('19:30')).toBeInTheDocument();
    expect(screen.getByText('20:30')).toBeInTheDocument();
    expect(screen.queryByText('10:00')).not.toBeInTheDocument();

    // Select a cinema again before changing date so the date-change reset is actually verified
    await user.selectOptions(cinemaSelect, CINEMA_1);
    expect(cinemaSelect).toHaveValue(CINEMA_1);
    expect(screen.queryByRole('heading', { name: 'Cinema Thủ Đức' })).not.toBeInTheDocument();

    fireEvent.change(dateInput, { target: { value: '2026-12-26' } });

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledTimes(3);
    });
    expect(apiFetch.mock.calls[2][0]).toContain('date=2026-12-26');
    expect(apiFetch.mock.calls[2][0]).toContain('timeSlot=evening');
    expect(cinemaSelect).toHaveValue('');
    expect(await screen.findByRole('heading', { name: 'Cinema Quận 1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cinema Thủ Đức' })).toBeInTheDocument();
    expect(screen.getByText('19:00')).toBeInTheDocument();
    expect(screen.getByText('20:15')).toBeInTheDocument();
  });

  it('clears the date without getting stuck in loading state and shows choose-date prompt', async () => {
    apiFetch
      .mockResolvedValueOnce({ data: SAMPLE_SHOWTIMES })
      .mockResolvedValueOnce({ data: DEC_27_SHOWTIMES });

    renderMovieShowtimes();
    await screen.findByRole('heading', { name: 'Cinema Quận 1' });

    const dateInput = screen.getByLabelText(/Ngày chiếu/i);
    fireEvent.change(dateInput, { target: { value: '' } });

    expect(
      screen.getByText('Vui lòng chọn ngày chiếu để xem lịch chiếu.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Đang tải suất chiếu...')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Cinema Quận 1' })).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);

    fireEvent.change(dateInput, { target: { value: '2026-12-27' } });
    expect(await screen.findByRole('heading', { name: 'Cinema Quận 1' })).toBeInTheDocument();
    expect(screen.getByText('11:00')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(apiFetch.mock.calls[1][0]).toContain('date=2026-12-27');
  });

  it('shows error alert when fetching fails and recovers when clicking Retry', async () => {
    const user = userEvent.setup();
    apiFetch
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ data: [SAMPLE_SHOWTIMES[0]] });

    renderMovieShowtimes();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không tải được lịch chiếu.');

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByRole('heading', { name: 'Cinema Quận 1' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it('navigates to /showtimes/:id/seats with movieSlug state when clicking a showtime link', async () => {
    const user = userEvent.setup();
    apiFetch.mockResolvedValueOnce({ data: [SAMPLE_SHOWTIMES[0]] });

    renderMovieShowtimes();

    const link = await screen.findByRole('link', {
      name: /Chọn ghế lúc 10:00, 2D, Phòng 1, Cinema Quận 1/i,
    });
    expect(link).toHaveAttribute('href', `/showtimes/${SAMPLE_SHOWTIMES[0].id}/seats`);

    await user.click(link);

    expect(await screen.findByTestId('seat-route-probe')).toHaveTextContent(
      `showtime:${SAMPLE_SHOWTIMES[0].id}|slug:${MOVIE.slug}`,
    );
  });
});
