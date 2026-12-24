import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useNavigate, useParams } from 'react-router';
import { beforeEach, it, expect, vi } from 'vitest';
import { BookingProvider, useBooking } from '../contexts/BookingContext';
import { useOptionalAuth } from '../contexts/AuthContext';
import { apiFetch, clearInMemoryGuestToken } from '../lib/apiClient';
import { prepareSeatHold, activeSeatHoldOptions } from '../lib/seatHoldApi';
import SeatMapPage from '../pages/SeatMapPage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn(), clearInMemoryGuestToken: vi.fn() }));
vi.mock('../lib/seatHoldApi', () => ({ prepareSeatHold: vi.fn(), activeSeatHoldOptions: vi.fn() }));
vi.mock('../contexts/AuthContext', () => ({ useOptionalAuth: vi.fn() }));
// These SeatMap tests drive transfer status through TransferControls.
// SeatMapCheckout.test.jsx exercises the real provider and Guest handoff.
vi.mock('../contexts/useHoldTransfer', () => ({
  useHoldTransfer: (state) => ({ status: state.holdTransfer }),
}));
// Simulate Checkout's hold actions and transfer state alongside the real B selection reducer.
vi.mock('../contexts/bookingReducer', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    initialBookingState: { ...original.initialBookingState, hold: null, holdTransfer: 'idle' },
    bookingReducer(state, action) {
      if (action.type === 'TRANSFER') return { ...state, holdTransfer: action.payload };
      if (action.type === 'CLEAR_HOLD') return { ...state, hold: null };
      if (action.type === 'SET_HOLD') return { ...state, hold: action.payload };
      const next = original.bookingReducer(state, action);
      return action.type === 'INIT_SHOWTIME'
        ? { ...next, hold: null, holdTransfer: state.holdTransfer }
        : next;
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
const hold = {
  holdId: 'confirmed',
  showtimeId: id,
  seatIds: ['A1'],
  expiresAt: new Date(Date.now() + 600000).toISOString(),
};
const active = vi.fn();
const submit = vi.fn();
const next = () => screen.getByRole('button', { name: /Tiếp tục chọn/ });
const seat = (n) => screen.getByRole('button', { name: new RegExp('Ghế A' + n) });
function Destination() {
  const { state } = useBooking();
  const navigate = useNavigate();
  const { showtimeId } = useParams();
  return (
    <>
      <button onClick={() => navigate(-1)}>Back</button>
      <span>{showtimeId}</span>
      <p>
        {state.hold?.holdId} {state.selectedSeats.map((s) => s.label).join(',')}
      </p>
    </>
  );
}
function TransferControls() {
  const { dispatch } = useBooking();
  return ['pending', 'conflict'].map((value) => (
    <button key={value} onClick={() => dispatch({ type: 'TRANSFER', payload: value })}>
      {value}
    </button>
  ));
}
function mount(detail = show) {
  const client = new QueryClient();
  apiFetch.mockImplementation(async (path) => ({ data: path.endsWith('/seats') ? seats : detail }));
  const tree = () => (
    <QueryClientProvider client={client}>
      <BookingProvider>
        <TransferControls />
        <MemoryRouter initialEntries={['/showtimes/' + id + '/seats']}>
          <Routes>
            <Route path="/showtimes/:showtimeId/seats" element={<SeatMapPage />} />
            <Route path="/showtimes/:showtimeId/checkout" element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </BookingProvider>
    </QueryClientProvider>
  );
  const view = render(tree());
  return { client, rerender: () => view.rerender(tree()) };
}
async function setup(detail = show) {
  const { client } = mount(detail);
  await screen.findByRole('button', { name: /Ghế A1/ });
  return () => client.refetchQueries({ queryKey: ['showtimes', id, 'seats'], type: 'active' });
}
beforeEach(() => {
  vi.resetAllMocks();
  useOptionalAuth.mockReturnValue(guest);
  active.mockResolvedValue(null);
  activeSeatHoldOptions.mockImplementation((auth) => ({
    queryKey: ['seat-holds', 'active', auth.user?.id ?? 'guest'],
    queryFn: active,
    enabled: !auth.isInitializing && (!auth.user || auth.user.role === 'customer'),
    retry: false,
    gcTime: 0,
  }));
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
  await waitFor(() => expect(next()).toBeEnabled());
  fireEvent.click(next());
  await screen.findByText('confirmed A1');
  expect(prepareSeatHold).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenLastCalledWith(auth);
});

it('verifies a lost POST before polling can discard our own held seat', async () => {
  const refresh = await setup();
  fireEvent.click(seat(1));
  let finish;
  active
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(hold);
  submit.mockRejectedValueOnce(new TypeError('lost response'));
  apiFetch.mockResolvedValue({ data: [{ ...seats[0], status: 'held' }] });
  fireEvent.click(next());
  await screen.findByText('Đang kiểm tra lượt giữ…');
  await act(refresh);
  expect(apiFetch).toHaveBeenCalledTimes(2);
  await act(async () => finish(hold));
  fireEvent.click(await screen.findByText('Tiếp tục đặt vé'));
  await screen.findByText('confirmed A1');
  expect(submit).toHaveBeenCalledTimes(1);
});

it('preserves the deadline on Back and rechecks before returning to checkout', async () => {
  await setup();
  fireEvent.click(seat(1));
  submit.mockResolvedValue(hold);
  active.mockResolvedValue(hold);
  fireEvent.click(next());
  fireEvent.click(await screen.findByText('Back'));
  const resume = await screen.findByText('Tiếp tục đặt vé');
  expect(screen.getByText(/Ghế A1/).querySelector('time')).toHaveAttribute(
    'datetime',
    hold.expiresAt,
  );
  active.mockResolvedValue(null);
  fireEvent.click(resume);
  await waitFor(() => expect(seat(1)).toBeEnabled());
  expect(screen.queryByText('Back')).not.toBeInTheDocument();
  expect(submit).toHaveBeenCalledTimes(1);
});

it.each([{ status: 409, code: 'ACTIVE_HOLD_EXISTS' }, { status: 408 }])(
  'offers the verified showtime after HTTP $status without a second POST',
  async (error) => {
    await setup();
    fireEvent.click(seat(1));
    active.mockResolvedValue({ ...hold, showtimeId: 'other-show' });
    submit.mockRejectedValueOnce(error);
    fireEvent.click(next());
    await screen.findByText(/đang giữ ghế ở suất khác/);
    fireEvent.click(screen.getByText('Về suất đang giữ'));
    await screen.findByText('other-show');
    expect(submit).toHaveBeenCalledTimes(1);
  },
);

it('blocks selection on an active lookup failure and allows a manual retry', async () => {
  active.mockRejectedValueOnce({ status: 500 });
  mount();
  const retry = await screen.findByText('Thử lại');
  expect(screen.getByRole('alert')).toHaveFocus();
  expect(apiFetch).toHaveBeenCalledTimes(1);
  fireEvent.click(retry);
  await screen.findByRole('button', { name: /Ghế A1/ });
});

it('respects Retry-After before retrying the active lookup', async () => {
  active.mockRejectedValueOnce({ status: 429, retryAfter: 30 });
  mount();
  const retry = await screen.findByText('Thử lại');
  expect(retry).toBeDisabled();
  fireEvent.click(retry);
  expect(active).toHaveBeenCalledTimes(1);
});

it('lets an expired Guest start over without creating another session until submit', async () => {
  active.mockRejectedValueOnce({ status: 401, code: 'GUEST_TOKEN_EXPIRED' });
  mount();
  fireEvent.click(await screen.findByText('Chọn lại ghế'));
  await screen.findByRole('button', { name: /Ghế A1/ });
  expect(clearInMemoryGuestToken).toHaveBeenCalledOnce();
  expect(prepareSeatHold).not.toHaveBeenCalled();
});

it('focuses the expired Guest notice and clears the failed POST on restart', async () => {
  await setup();
  submit.mockRejectedValueOnce({ status: 401, code: 'GUEST_TOKEN_EXPIRED' });
  fireEvent.click(seat(1));
  fireEvent.click(next());
  const restart = await screen.findByText('Chọn lại ghế');
  expect(screen.getByRole('alert')).toHaveFocus();
  fireEvent.click(restart);
  await screen.findByRole('button', { name: /Ghế A1/ });
  expect(screen.queryByText(/Phiên khách đã hết hạn/)).not.toBeInTheDocument();
  expect(next()).toBeEnabled();
  submit.mockResolvedValueOnce(hold);
  fireEvent.click(next());
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  expect(prepareSeatHold).toHaveBeenCalledTimes(2);
});

it('discards a closed attempt when a replay is no longer active', async () => {
  await setup();
  fireEvent.click(seat(1));
  submit.mockRejectedValueOnce({ code: 'HOLD_NOT_CURRENT' }).mockResolvedValueOnce(hold);
  fireEvent.click(next());
  await screen.findByText(/Lượt giữ đã kết thúc/);
  await waitFor(() => expect(next()).toBeEnabled());
  fireEvent.click(next());
  await screen.findByText('confirmed A1');
  expect(prepareSeatHold).toHaveBeenCalledTimes(2);
});

it('checks again when a delayed POST first becomes visible in polling', async () => {
  const refresh = await setup();
  fireEvent.click(seat(1));
  submit.mockRejectedValueOnce(new TypeError('lost response'));
  fireEvent.click(next());
  await screen.findByText(/Chưa thể xác nhận/);
  await waitFor(() => expect(next()).toBeEnabled());
  active.mockResolvedValue(hold);
  apiFetch.mockResolvedValue({ data: [{ ...seats[0], status: 'held' }] });
  await act(refresh);
  await screen.findByText(/Ghế A1 · Giữ đến/);
  expect(screen.queryByText(/đã được bỏ/)).not.toBeInTheDocument();
});

it('ignores a late guest lookup after login', async () => {
  let finish;
  active.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { rerender } = mount();
  await screen.findByText('Đang kiểm tra lượt giữ…');
  useOptionalAuth.mockReturnValue({
    ...guest,
    user: { id: '12', role: 'customer' },
    accessToken: 'jwt',
  });
  rerender();
  await screen.findByRole('button', { name: /Ghế A1/ });
  await act(async () => finish(hold));
  expect(seat(1)).toBeEnabled();
  expect(screen.queryByText('Tiếp tục đặt vé')).not.toBeInTheDocument();
});

it('pauses the map during transfer and sends conflicts to Checkout', async () => {
  const refresh = await setup();
  fireEvent.click(screen.getByText('pending'));
  await act(refresh);
  expect(screen.queryByRole('button', { name: /Ghế A1/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('conflict'));
  expect(screen.getByRole('link', { name: 'Kiểm tra lượt giữ' })).toHaveAttribute(
    'href',
    '/showtimes/' + id + '/checkout',
  );
  expect(active).toHaveBeenCalledTimes(1);
  expect(apiFetch).toHaveBeenCalledTimes(2);
});
