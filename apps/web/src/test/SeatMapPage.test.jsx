import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '../contexts/BookingContext';
import { apiFetch } from '../lib/apiClient';
import SeatMapPage from '../pages/SeatMapPage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));

const id = 'b1254d8e-4433-45f8-aaa8-d52a91ff1001';
const other = 'b1254d8e-4433-45f8-aaa8-d52a91ff1002';
const showtime = {
  id,
  movieTitle: 'Phim mẫu',
  cinemaName: 'CineVN',
  screenName: 'Phòng 3',
  startsAt: '2099-12-20T17:30:00Z',
  status: 'on_sale',
  format: '2D',
};
const seats = [
  { id: 'a1', rowLabel: 'A', colNumber: 1, seatType: 'normal', status: 'held' },
  { id: 'a3', rowLabel: 'A', colNumber: 3, seatType: 'vip', status: 'booked' },
  { id: 'e3', rowLabel: 'E', colNumber: 3, seatType: 'couple', status: 'available' },
];

function setup(param = id) {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BookingProvider>
        <MemoryRouter initialEntries={[`/showtimes/${param}/seats`]}>
          <Link to={`/showtimes/${other}/seats`}>Suất tiếp theo</Link>
          <Routes>
            <Route path="/showtimes/:showtimeId/seats" element={<SeatMapPage />} />
          </Routes>
        </MemoryRouter>
      </BookingProvider>
    </QueryClientProvider>,
  );
  return user;
}

describe('SeatMapPage', () => {
  beforeEach(() => apiFetch.mockReset());

  it('uses Vietnam time, preserves column gaps and counts a couple as one selection', async () => {
    apiFetch.mockResolvedValueOnce({ data: showtime }).mockResolvedValueOnce({ data: seats });
    const user = setup();
    const couple = await screen.findByRole('button', { name: /Ghế E3, Đôi/ });
    expect(apiFetch.mock.calls.map(([path]) => path)).toEqual([
      `/showtimes/${id}`,
      `/showtimes/${id}/seats`,
    ]);
    expect(screen.getByText('00:30 · 21/12/2099')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ghế A1/ })).toBeDisabled();
    const booked = screen.getByRole('button', { name: /Ghế A3/ });
    expect(booked).toBeDisabled();
    expect(booked.parentElement).toHaveStyle({ gridColumn: '3' });
    await user.click(couple);
    expect(screen.getByText('1/8')).toBeInTheDocument();
    expect(couple).toHaveTextContent('E3');
    expect(screen.getByRole('list', { name: 'Ghế đang chọn' })).toHaveTextContent('E3');
  });

  it('uses showtime multipliers, rounds each ticket and removes the subtotal after deselection', async () => {
    const pricing = {
      basePrice: 75001,
      formatSurcharge: 10000,
      vipMultiplier: 1.5,
      coupleMultiplier: 2.5,
    };
    const vip = { id: 'c2', rowLabel: 'C', colNumber: 2, seatType: 'vip', status: 'available' };
    apiFetch
      .mockResolvedValueOnce({ data: { ...showtime, pricing } })
      .mockResolvedValueOnce({ data: [...seats, vip] });
    const user = setup();
    const couple = await screen.findByRole('button', { name: /Ghế E3/ });
    const single = screen.getByRole('button', { name: /Ghế C2/ });
    await user.click(couple);
    expect(screen.getByText('197.503 ₫')).toBeInTheDocument();
    await user.click(single);
    expect(screen.getByText('320.005 ₫')).toBeInTheDocument();
    await user.click(single);
    await user.click(couple);
    expect(screen.queryByText('Tạm tính vé')).not.toBeInTheDocument();
  });

  it('does not invent a free ticket when the showtime has no pricing', async () => {
    apiFetch
      .mockResolvedValueOnce({ data: { ...showtime, pricing: null } })
      .mockResolvedValueOnce({ data: seats });
    const user = setup();
    await user.click(await screen.findByRole('button', { name: /Ghế E3/ }));
    expect(screen.getByText(/Chưa có giá vé/)).toBeInTheDocument();
    expect(screen.queryByText(/₫/)).not.toBeInTheDocument();
  });

  it('warns about a new single seat next to a gap and lets the user fix it', async () => {
    const row = [1, 2, 3, 5, 6].map((colNumber) => ({
      id: 'a' + colNumber,
      rowLabel: 'A',
      colNumber,
      seatType: 'normal',
      status: 'available',
    }));
    apiFetch.mockResolvedValueOnce({ data: showtime }).mockResolvedValueOnce({ data: row });
    const user = setup();
    await user.click(await screen.findByRole('button', { name: /Ghế A1/ }));
    expect(screen.queryByText(/để trống riêng ghế/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Ghế A2/ }));
    expect(
      screen.getByText(
        'Lựa chọn này sẽ để trống riêng ghế A3. Vui lòng chọn thêm A3 hoặc đổi vị trí khác.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Ghế A3/ }));
    expect(screen.queryByText(/để trống riêng ghế/)).not.toBeInTheDocument();
    expect(screen.getByText('3/8')).toBeInTheDocument();
  });

  it('suggests changing seats instead of adding a single seat at the limit', async () => {
    const row = Array.from({ length: 9 }, (_, i) => ({
      id: 'a' + (i + 1),
      rowLabel: 'A',
      colNumber: i + 1,
      seatType: 'normal',
      status: 'available',
    }));
    apiFetch.mockResolvedValueOnce({ data: showtime }).mockResolvedValueOnce({ data: row });
    const user = setup();
    const buttons = await screen.findAllByRole('button', { name: /Ghế A\d/ });
    for (const button of buttons.slice(0, 8)) await user.click(button);
    expect(screen.getByText('8/8')).toBeInTheDocument();
    expect(
      screen.getByText('Lựa chọn này sẽ để trống riêng ghế A9. Vui lòng đổi vị trí ghế đã chọn.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/chọn thêm|Đã đạt giới hạn/)).not.toBeInTheDocument();
    await user.click(buttons[7]);
    expect(screen.queryByText(/để trống riêng ghế/)).not.toBeInTheDocument();
  });

  it('cancels the pending showtime detail request when switching shows', async () => {
    const pending = () => new Promise(() => {});
    apiFetch.mockImplementationOnce(pending).mockImplementationOnce(pending);
    const user = setup();
    const { signal } = apiFetch.mock.calls[0][1];
    expect(signal.aborted).toBe(false);

    await user.click(screen.getByRole('link', { name: 'Suất tiếp theo' }));
    expect(signal.aborted).toBe(true);
    expect(apiFetch.mock.calls[1][0]).toBe(`/showtimes/${other}`);
    expect(apiFetch.mock.calls[1][1].signal.aborted).toBe(false);
  });

  it('clears selection when the route changes even if the room is the same', async () => {
    apiFetch
      .mockResolvedValueOnce({ data: showtime })
      .mockResolvedValueOnce({ data: seats })
      .mockResolvedValueOnce({ data: { ...showtime, id: other, movieTitle: 'Phim khác' } })
      .mockResolvedValueOnce({ data: seats });
    const user = setup();
    await user.click(await screen.findByRole('button', { name: /Ghế E3/ }));
    await user.click(screen.getByText('Suất tiếp theo'));
    await screen.findByText('Phim khác');
    expect(await screen.findByText('0/8')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ghế E3/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('rejects an invalid route without sending requests', () => {
    setup('bad-id');
    expect(screen.getByRole('alert')).toHaveTextContent('Không tìm thấy');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('stops at a missing showtime without offering a pointless retry', async () => {
    apiFetch.mockRejectedValueOnce({ status: 404 });
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy');
    expect(screen.queryByText('Thử lại')).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it.each([{ status: 'cancelled' }, { startsAt: '2000-01-01T00:00:00Z' }])(
    'does not load seats for a closed showtime %o',
    async (change) => {
      apiFetch.mockResolvedValueOnce({ data: { ...showtime, ...change } });
      setup();
      await screen.findByText(/ngừng bán/);
      expect(apiFetch).toHaveBeenCalledTimes(1);
    },
  );

  it('retries only the failed seat request and distinguishes an empty room', async () => {
    apiFetch
      .mockResolvedValueOnce({ data: showtime })
      .mockRejectedValueOnce({ status: 500 })
      .mockResolvedValueOnce({ data: [] });
    const user = setup();
    await user.click(await screen.findByText('Thử lại'));
    await screen.findByText(/Chưa có sơ đồ/);
    expect(apiFetch.mock.calls[2][0]).toBe(`/showtimes/${id}/seats`);
  });

  it('keeps the map visible when no seats are available', async () => {
    apiFetch
      .mockResolvedValueOnce({ data: showtime })
      .mockResolvedValueOnce({ data: seats.slice(0, 2) });
    setup();
    await screen.findByText(/không còn ghế trống/);
    expect(screen.getByRole('button', { name: /Ghế A3/ })).toBeDisabled();
  });
});
