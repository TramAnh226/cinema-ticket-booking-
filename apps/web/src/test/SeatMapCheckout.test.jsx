import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../contexts/AuthContext';
import { BookingProvider, useBooking } from '../contexts/BookingContext';
import {
  getInMemoryGuestToken,
  setInMemoryAccessToken,
  setInMemoryGuestToken,
} from '../lib/apiClient';
import SeatMapPage from '../pages/SeatMapPage';
import CheckoutShowtimePage from '../pages/CheckoutShowtimePage';
import { holdAction, seatId, showId } from './holdFixture';

afterEach(() => {
  vi.unstubAllGlobals();
  setInMemoryGuestToken(null);
  setInMemoryAccessToken(null);
});

function mountFlow(lookup) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const seat = {
    id: seatId(0),
    rowLabel: 'A',
    colNumber: 1,
    seatType: 'normal',
    status: 'available',
  };
  const hold = holdAction([seat]).payload;
  const ok = (data) => Response.json({ data });
  const active = vi.fn(lookup ?? (() => ok(hold)));
  const poll = vi.fn(() => ok([seat]));
  const post = vi.fn(() => Response.json({ data: hold }, { status: 201 }));
  const transfer = vi.fn(() => ok(hold));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, opts) => {
      if (url.endsWith('/guest-sessions')) return ok({ guestToken: 'test-guest' });
      if (url.endsWith('/seats')) return poll(opts);
      if (url.endsWith('/seat-holds')) return post(opts);
      if (url.endsWith('/seat-holds/active')) return active(opts);
      if (url.endsWith('/seat-holds/' + hold.holdId + '/owner')) return transfer(opts);
      if (url.includes('/combos?'))
        return Response.json({
          data: [],
          pagination: { page: 1, pageSize: 4, total: 0, totalPages: 0 },
        });
      if (url.endsWith('/showtimes/' + showId))
        return ok({
          id: showId,
          startsAt: '2099-01-01T00:00:00Z',
          status: 'on_sale',
          movieTitle: 'Phim',
          format: '2D',
          pricing: { basePrice: 75000, formatSurcharge: 0 },
        });
      throw new Error('Unexpected request ' + url);
    }),
  );
  let state, auth;
  function Flow() {
    state = useBooking().state;
    auth = useAuth();
    return (
      <Routes>
        <Route path="/showtimes/:showtimeId/seats" element={<SeatMapPage />} />
        <Route path="/showtimes/:showtimeId/checkout" element={<CheckoutShowtimePage />} />
      </Routes>
    );
  }
  render(
    <QueryClientProvider client={client}>
      <AuthProvider skipInitialRefresh>
        <BookingProvider>
          <MemoryRouter initialEntries={['/showtimes/' + showId + '/seats']}>
            <Flow />
          </MemoryRouter>
        </BookingProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  return {
    client,
    active,
    hold,
    poll,
    post,
    transfer,
    state: () => state,
    login: () => auth.setSession({ id: 'customer', role: 'customer' }, 'jwt'),
  };
}

it('hands a Guest hold from SeatMap to Checkout without letting a pending poll remove the seat', async () => {
  const { client, hold, poll, post, state } = mountFlow();
  fireEvent.click(await screen.findByRole('button', { name: /Ghế A1/ }));
  poll.mockImplementationOnce(() => new Promise(() => {}));
  void client.refetchQueries({ queryKey: ['showtimes', showId, 'seats'] });
  const signal = poll.mock.calls.at(-1)[0].signal;
  fireEvent.click(screen.getByRole('button', { name: /Tiếp tục chọn/ }));
  await screen.findByRole('button', { name: 'Đổi ghế' });
  expect(signal.aborted).toBe(true);
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][0].headers.get('X-Guest-Token')).toBe('test-guest');
  expect(state().hold).toEqual(hold);
  expect(state().selectedSeats.map((s) => s.id)).toEqual(hold.seatIds);
});

it('transfers one late Guest hold after login while SeatMap is waiting for the POST', async () => {
  const { hold, post, transfer, state, login } = mountFlow();
  const { promise, resolve } = Promise.withResolvers();
  post.mockReturnValueOnce(promise);
  fireEvent.click(await screen.findByRole('button', { name: /Ghế A1/ }));
  fireEvent.click(screen.getByRole('button', { name: /Tiếp tục chọn/ }));
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  act(login);
  expect(await screen.findByText(/Đang chuyển lượt giữ sang tài khoản/)).toBeVisible();
  expect(transfer).not.toHaveBeenCalled();
  await act(async () => resolve(Response.json({ data: hold }, { status: 201 })));
  await waitFor(() => expect(state().holdTransfer).toBe('idle'));
  expect(state().hold).toEqual(hold);
  expect(post).toHaveBeenCalledTimes(1);
  expect(transfer).toHaveBeenCalledTimes(1);
  const [opts] = transfer.mock.calls[0];
  expect(opts.method).toBe('PUT');
  expect(opts.headers.get('Authorization')).toBe('Bearer jwt');
  expect(opts.headers.get('X-Guest-Token')).toBe('test-guest');
  expect(getInMemoryGuestToken()).toBeNull();
});

it('ignores the old Guest active hold after login and keeps the Customer seat map usable', async () => {
  setInMemoryGuestToken('test-guest');
  const { promise, resolve } = Promise.withResolvers();
  const { hold, active, login, state, transfer } = mountFlow(({ headers }) =>
    headers.has('Authorization') ? Response.json({ data: null }) : promise,
  );
  await waitFor(() => expect(active).toHaveBeenCalledTimes(1));
  expect(active.mock.calls[0][0].headers.get('X-Guest-Token')).toBe('test-guest');
  act(login);
  await screen.findByRole('button', { name: /Ghế A1/ });
  expect(active.mock.calls[1][0].headers.get('Authorization')).toBe('Bearer jwt');
  expect(active.mock.calls[1][0].headers.has('X-Guest-Token')).toBe(false);
  await act(async () => resolve(Response.json({ data: hold })));
  expect(screen.getByRole('button', { name: /Ghế A1/ })).toBeEnabled();
  expect(state().hold).toBeNull();
  expect(transfer).not.toHaveBeenCalled();
});
