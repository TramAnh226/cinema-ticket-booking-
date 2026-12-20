import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router';
import { beforeEach, it, expect, vi } from 'vitest';
import { BookingProvider, useBooking } from '../contexts/BookingContext';
import { useOptionalAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/apiClient';
import { prepareSeatHold } from '../lib/seatHoldApi';
import SeatMapPage from '../pages/SeatMapPage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('../lib/seatHoldApi', () => ({ prepareSeatHold: vi.fn() }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: vi.fn() }));
// Simulate C2d's SET_HOLD while testing selection and polling with the real B reducer.
vi.mock('../contexts/bookingReducer', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    bookingReducer(state, action) {
      if (action.type === 'SET_HOLD') return { ...state, hold: action.payload };
      const next = original.bookingReducer(state, action);
      return action.type === 'INIT_SHOWTIME' ? { ...next, hold: null } : next;
    },
  };
});

const id = 'b1254d8e-4433-45f8-aaa8-d52a91ff1001';
const show = {
  id,
  startsAt: '2099-01-01T00:00:00Z',
  status: 'on_sale',
  pricing: { basePrice: 75000, formatSurcharge: 0 },
};
const seats = [1, 2, 3].map((colNumber) => ({
  id: 'A' + colNumber,
  rowLabel: 'A',
  colNumber,
  seatType: 'normal',
  status: 'available',
}));
const guest = { isInitializing: false, user: null, accessToken: null };
const hold = { holdId: 'confirmed', showtimeId: id, seatIds: ['A1'], expiresAt: show.startsAt };
const submit = vi.fn();
const next = () => screen.getByRole('button', { name: /Tiếp tục chọn/ });
const seat = (n) => screen.getByRole('button', { name: new RegExp('Ghế A' + n) });
function Destination() {
  const { state } = useBooking();
  return (
    <p>
      {state.hold?.holdId} {state.selectedSeats.map((s) => s.label).join(',')}
    </p>
  );
}
async function setup(detail = show) {
  const client = new QueryClient();
  apiFetch.mockResolvedValueOnce({ data: detail }).mockResolvedValue({ data: seats });
  render(
    <QueryClientProvider client={client}>
      <BookingProvider>
        <MemoryRouter initialEntries={['/showtimes/' + id + '/seats']}>
          <Routes>
            <Route path="/showtimes/:showtimeId/seats" element={<SeatMapPage />} />
            <Route path="/showtimes/:showtimeId/checkout" element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </BookingProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('button', { name: /Ghế A1/ });
  return () => client.refetchQueries({ queryKey: ['showtimes', id, 'seats'] });
}
beforeEach(() => {
  vi.resetAllMocks();
  useOptionalAuth.mockReturnValue(guest);
  prepareSeatHold.mockReturnValue(submit);
});

it('blocks empty and orphan selections and accepts a valid selection', async () => {
  await setup();
  expect(next()).toBeDisabled();
  fireEvent.click(seat(1));
  expect(next()).toBeEnabled();
  fireEvent.click(seat(2));
  expect(next()).toBeDisabled();
  fireEvent.click(seat(3));
  expect(next()).toBeEnabled();
  expect(prepareSeatHold).not.toHaveBeenCalled();
});
it('blocks missing pricing', async () => {
  await setup({ ...show, pricing: null });
  fireEvent.click(seat(1));
  expect(next()).toBeDisabled();
});
it.each([
  { ...guest, isInitializing: true },
  { ...guest, user: { role: 'staff' } },
])('blocks unavailable auth %#', async (auth) => {
  useOptionalAuth.mockReturnValue(auth);
  await setup();
  fireEvent.click(seat(1));
  expect(next()).toBeDisabled();
});
it('blocks stale availability until a successful refresh', async () => {
  const refresh = await setup();
  fireEvent.click(seat(1));
  apiFetch.mockRejectedValueOnce({ status: 500 });
  await act(refresh);
  await waitFor(() => expect(next()).toBeDisabled());
  await act(refresh);
  await waitFor(() => expect(next()).toBeEnabled());
});
it('cancels an in-flight poll, locks selection and navigates with the accepted hold', async () => {
  const refresh = await setup();
  const user = userEvent.setup();
  await user.click(seat(1));
  apiFetch.mockImplementationOnce(() => new Promise(() => {}));
  void refresh();
  const signal = apiFetch.mock.calls.at(-1)[1].signal;
  let finish;
  submit.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  next().focus();
  await user.keyboard('{Enter}');
  const pending = await screen.findByRole('button', { name: /Đang giữ ghế/ });
  expect(signal.aborted).toBe(true);
  expect(seat(1)).toBeDisabled();
  expect(seat(2)).toBeDisabled();
  fireEvent.click(pending);
  await act(refresh);
  expect(apiFetch).toHaveBeenCalledTimes(3);
  expect(submit).toHaveBeenCalledTimes(1);
  expect(prepareSeatHold).toHaveBeenCalledWith({ showtimeId: id, seatIds: ['A1'] });
  await act(async () => finish(hold));
  await screen.findByText('confirmed A1');
});
it('refreshes seats after a conflict and stays on SeatMap', async () => {
  await setup();
  fireEvent.click(seat(1));
  submit.mockRejectedValueOnce({ status: 409, code: 'SEAT_TAKEN' });
  apiFetch.mockResolvedValue({ data: [{ ...seats[0], status: 'held' }, ...seats.slice(1)] });
  fireEvent.click(next());
  await screen.findByText(/Ghế A1 đã được bỏ/);
  expect(seat(1)).toBeDisabled();
  expect(seat(2)).toBeEnabled();
  expect(screen.getByText('0/8')).toBeInTheDocument();
});
it('keeps the request for an uncertain retry and uses the current Customer', async () => {
  const auth = { user: { role: 'customer', id: '12' }, accessToken: 'jwt', isInitializing: false };
  useOptionalAuth.mockReturnValue(auth);
  await setup();
  fireEvent.click(seat(1));
  submit.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(hold);
  fireEvent.click(next());
  await screen.findByText(/Chưa thể xác nhận/);
  fireEvent.click(next());
  await screen.findByText('confirmed A1');
  expect(prepareSeatHold).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenLastCalledWith(auth);
});
