import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '../contexts/BookingContext';
import { apiFetch } from '../lib/apiClient';
import SeatMapPage from '../pages/SeatMapPage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));

const id = 'b1254d8e-4433-45f8-aaa8-d52a91ff1001';
const path = '/showtimes/' + id + '/seats';
const pricing = {
  basePrice: 90000,
  formatSurcharge: 0,
  vipMultiplier: 1.25,
  coupleMultiplier: 2.1,
};
const available = ['C1', 'C2', 'C3', 'C4', 'C5', 'E3', 'F1', 'F2', 'F3', 'F4'].map((label) => ({
  id: label,
  rowLabel: label[0],
  colNumber: Number(label[1]),
  seatType: label[0] === 'C' ? 'vip' : label[0] === 'E' ? 'couple' : 'normal',
  status: 'available',
}));
const seat = (label) => screen.getByRole('button', { name: new RegExp('Ghế ' + label + ',') });
const click = (...labels) => labels.forEach((label) => fireEvent.click(seat(label)));
const tick = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
let data;
async function setup(startIn = 600000) {
  const show = {
    id,
    movieTitle: 'Phim mẫu',
    startsAt: new Date(Date.now() + startIn).toISOString(),
    status: 'on_sale',
    pricing,
  };
  data = available;
  apiFetch.mockResolvedValueOnce({ data: show }).mockImplementation(async () => ({ data }));
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <BookingProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/showtimes/:showtimeId/seats" element={<SeatMapPage />} />
          </Routes>
        </MemoryRouter>
      </BookingProvider>
    </QueryClientProvider>,
  );
  await tick(10);
  await tick(10);
  return view;
}

describe('SeatMap availability polling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiFetch.mockReset();
  });
  afterEach(() => {
    cleanup();
    focusManager.setFocused(undefined);
    onlineManager.setOnline(true);
    vi.useRealTimers();
  });

  it('polls only seats every 5 s and reconciles the subtotal, warning and selection', async () => {
    await setup();
    click('C3', 'E3', 'C4');
    expect(screen.getByText('414.000 ₫')).toBeInTheDocument();
    expect(screen.getByText(/để trống riêng ghế C5/)).toBeInTheDocument();
    const change = (status) => available.map((s) => (s.id === 'C4' ? { ...s, status } : s));
    data = change('held');
    await tick(4900);
    expect(apiFetch).toHaveBeenCalledTimes(2);
    await tick(100);
    expect(seat('C4')).toBeDisabled();
    expect(screen.getByText('2/8')).toBeInTheDocument();
    expect(screen.getByText('301.500 ₫')).toBeInTheDocument();
    expect(screen.queryByText(/để trống riêng/)).not.toBeInTheDocument();
    const notice = screen.getByText(/Ghế C4 đã được bỏ/);
    await tick(5000);
    expect(screen.getByText(/Ghế C4 đã được bỏ/)).toBe(notice);
    data = available;
    await tick(5000);
    expect(seat('C4')).toBeEnabled();
    expect(screen.queryByText(/đã được bỏ/)).not.toBeInTheDocument();
    expect(seat('C4')).toHaveAttribute('aria-pressed', 'false');
    click('C3');
    expect(screen.queryByText(/đã được bỏ/)).not.toBeInTheDocument();
    expect(apiFetch.mock.calls.slice(1).map(([url]) => url)).toEqual(Array(4).fill(path));
  });

  it('frees space at the limit and reports multiple losses once even if the room sells out', async () => {
    await setup();
    click(...available.slice(0, 8).map((s) => s.id));
    expect(seat('F4')).toBeDisabled();
    data = available.slice(1);
    await tick(5000);
    expect(screen.getByText('7/8')).toBeInTheDocument();
    expect(seat('F4')).toBeEnabled();
    data = available.map((s) => ({ ...s, status: 'booked' }));
    await tick(5000);
    expect(screen.getByText(/C2, C3, C4, C5, E3, F1, F2 đã được bỏ/)).toBeInTheDocument();
    expect(screen.getAllByText(/đã được bỏ/)).toHaveLength(1);
    expect(screen.queryByText('Tạm tính vé')).not.toBeInTheDocument();
    expect(screen.getByText(/không còn ghế trống/)).toBeInTheDocument();
    expect(screen.getByText('0/8')).toBeInTheDocument();
    data = available;
    await tick(5000);
    expect(screen.getByText('0/8')).toBeInTheDocument();
  });

  it('discards missing seats on an empty snapshot without restoring them later', async () => {
    await setup();
    click('E3');
    data = [];
    await tick(5000);
    expect(screen.getByText(/Chưa có sơ đồ/)).toBeInTheDocument();
    expect(screen.getByText(/Ghế E3 đã được bỏ/)).toBeInTheDocument();
    expect(screen.queryByText(/Vui lòng chọn ghế khác/)).not.toBeInTheDocument();
    data = available;
    await tick(5000);
    expect(screen.getByText('0/8')).toBeInTheDocument();
    expect(screen.queryByText(/đã được bỏ/)).not.toBeInTheDocument();
  });

  it('stops polling a missing showtime instead of displaying stale seats', async () => {
    await setup();
    apiFetch.mockRejectedValueOnce({ status: 404 });
    await tick(5000);
    expect(screen.getByRole('alert')).toHaveTextContent('Không tìm thấy suất chiếu');
    expect(screen.queryByRole('button', { name: /Ghế E3/ })).not.toBeInTheDocument();
    await tick(15000);
    expect(apiFetch).toHaveBeenCalledTimes(3);
  });

  it('keeps the last selection across 500 and offline, refreshing on reconnect', async () => {
    await setup();
    click('E3');
    apiFetch.mockRejectedValueOnce({ status: 500 });
    await tick(5000);
    expect(screen.getByText(/Trạng thái ghế có thể/)).toBeInTheDocument();
    act(() => onlineManager.setOnline(false));
    await tick(10000);
    expect(seat('E3')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('189.000 ₫')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(3);
    act(() => onlineManager.setOnline(true));
    await tick(20);
    expect(screen.queryByText(/Trạng thái ghế có thể/)).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(4);
  });

  it('respects Retry-After even on focus and refreshes after the cooldown', async () => {
    await setup();
    apiFetch.mockRejectedValueOnce({ status: 429, retryAfter: 12 });
    await tick(5000);
    act(() => focusManager.setFocused(false));
    await tick(5000);
    act(() => focusManager.setFocused(true));
    await tick(6900);
    expect(apiFetch).toHaveBeenCalledTimes(3);
    await tick(100);
    expect(apiFetch).toHaveBeenCalledTimes(4);
  });

  it('pauses in background, refreshes on focus and stops on unmount', async () => {
    const view = await setup();
    act(() => focusManager.setFocused(false));
    await tick(12000);
    expect(apiFetch).toHaveBeenCalledTimes(2);
    act(() => focusManager.setFocused(true));
    await tick(10);
    expect(apiFetch).toHaveBeenCalledTimes(3);
    expect(apiFetch.mock.calls[2][0]).toBe(path);
    view.unmount();
    await tick(10000);
    expect(apiFetch).toHaveBeenCalledTimes(3);
  });

  it('does not overlap slow requests and cancels when the show starts', async () => {
    await setup(18000);
    apiFetch.mockImplementationOnce(() => new Promise(() => {}));
    await tick(16000);
    expect(apiFetch).toHaveBeenCalledTimes(3);
    const { signal } = apiFetch.mock.calls[2][1];
    expect(signal.aborted).toBe(false);
    await tick(2100);
    expect(signal.aborted).toBe(true);
    expect(screen.getByText(/đã bắt đầu/)).toBeInTheDocument();
    await tick(10000);
    expect(apiFetch).toHaveBeenCalledTimes(3);
  });
});
