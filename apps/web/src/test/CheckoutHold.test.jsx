import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, Link } from 'react-router';
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, afterEach, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import {
  setInMemoryAccessToken,
  setInMemoryGuestToken,
  getInMemoryGuestToken,
} from '@/lib/apiClient';
import { bookingReducer, initialBookingState } from '@/contexts/bookingReducer';
import CheckoutShowtimePage from '@/pages/CheckoutShowtimePage';
import { showId, seatId, holdId, holdAction } from './holdFixture';

const seat = { id: seatId(0), label: 'D4', type: 'normal' };
const show = {
  id: showId,
  startsAt: '2099-10-10T10:00:00Z',
  status: 'on_sale',
  movieTitle: 'Phim',
  format: '2D',
  pricing: { basePrice: 75000 },
};
const member = {
  id: 'customer',
  role: 'customer',
  fullName: 'Nguyễn An',
  email: 'an@example.com',
  phone: '0901234567',
};
const combo = {
  id: seatId(4),
  name: 'Solo',
  slug: 'solo',
  imageUrl: null,
  description: null,
  isActive: true,
  price: 65000,
};
const path = '/showtimes/' + showId + '/checkout';
const ok = (data) => Response.json({ data });
const error = (status, code) => Response.json({ error: { code } }, { status });
const button = (name) => screen.getByRole('button', { name });

function setup({ guest = true, local = true, other = false, realBooking = false } = {}) {
  const user = userEvent.setup();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 30000 } },
  });
  const hold = holdAction([seat]).payload;
  const api = {
    book: vi.fn(),
    refresh: vi.fn(() => Response.json({ user: member, accessToken: 'renewed' })),
    payment: vi.fn(() => ok(session())),
    redirect: vi.fn(),
    active: vi.fn(() => ok(hold)),
    release: vi.fn(() => new Response(null, { status: 204 })),
    put: vi.fn(() => ok(hold)),
    seats: vi.fn(() =>
      ok([{ id: seat.id, rowLabel: 'D', colNumber: 4, seatType: 'normal', status: 'held' }]),
    ),
    detail: vi.fn(() => ok(show)),
    combo: vi.fn(() => ok(combo)),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      if (url.endsWith('/auth/refresh')) return api.refresh();
      if (url.endsWith('/payment-sessions')) return api.payment(url, options);
      if (url.endsWith('/bookings')) return api.book(options);
      if (url.endsWith('/seat-holds/active')) return api.active(options);
      if (url.endsWith('/owner')) return api.put(options, url);
      if (options.method === 'DELETE') return api.release(options, url);
      if (url.endsWith('/seats')) return api.seats(options);
      if (url.includes('/combos?'))
        return Response.json({
          data: [],
          pagination: { page: 1, pageSize: 4, total: 0, totalPages: 0 },
        });
      if (url.endsWith('/combos/' + combo.id)) return api.combo(options);
      return api.detail(options);
    }),
  );
  let context, auth;
  function Controls() {
    context = useBooking();
    auth = useAuth();
    const { dispatch } = context;
    return (
      <>
        <button
          onClick={() => {
            if (guest) setInMemoryGuestToken('fixture');
            else auth.setSession(member, 'jwt');
            if (local) {
              dispatch({ type: 'INIT_SHOWTIME', payload: { showtimeId: showId } });
              dispatch({ type: 'TOGGLE_SEAT', payload: seat });
              dispatch({ type: 'SET_HOLD', payload: hold });
              dispatch({
                type: 'SET_COMBO_QTY',
                payload: { ...combo, unitPrice: 65000, quantity: 1 },
              });
            }
          }}
        >
          Chuẩn bị
        </button>
        <button onClick={() => auth.setSession(member, 'jwt')}>Đăng nhập</button>
        <Link to="/seats">Back</Link>
        <Link to={other ? '/showtimes/' + seatId(2) + '/checkout' : path}>Checkout</Link>
        <Routes>
          <Route
            path="/showtimes/:showtimeId/checkout"
            element={
              <CheckoutShowtimePage
                onRedirectToPayment={api.redirect}
                onConfirm={realBooking ? undefined : vi.fn()}
              />
            }
          />
          <Route path="*" element={<p>SeatMap</p>} />
        </Routes>
      </>
    );
  }
  render(
    <QueryClientProvider client={client}>
      <AuthProvider skipInitialRefresh>
        <BookingProvider>
          <MemoryRouter initialEntries={['/seats']}>
            <Controls />
          </MemoryRouter>
        </BookingProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  const click = async (name) => user.click(await screen.findByRole('button', { name }));
  const open = async () => user.click(screen.getByText('Checkout'));
  return {
    api,
    client,
    hold,
    dispatch: (action) => context.dispatch(action),
    track: (operation) => context.trackGuestHold(operation),
    retry: () => context.transfer.retry(),
    state: () => context.state,
    auth: () => auth,
    click,
    open,
    back: () => user.click(screen.getByText('Back')),
    start: async () => {
      await click('Chuẩn bị');
      await open();
    },
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setInMemoryGuestToken(null);
  setInMemoryAccessToken(null);
});

it('restores a customer from active plus public seat metadata without extending the hold', async () => {
  const { start, state, hold, api } = setup({ guest: false, local: false });
  await start();
  expect(await screen.findByText('D4')).toBeVisible();
  expect(state().hold).toEqual(hold);
  expect(state().selectedSeats[0]).toMatchObject(seat);
  expect(api.active).toHaveBeenCalledTimes(1);
  expect(api.active.mock.calls[0][0].headers.get('Authorization')).toBe('Bearer jwt');
  expect(api.seats).toHaveBeenCalledTimes(1);
});

it('does not infer a guest identity after F5 or create a guest token', async () => {
  const { open, api } = setup();
  await open();
  expect(await screen.findByRole('link', { name: 'Chọn lại ghế' })).toHaveAttribute(
    'href',
    path.replace('checkout', 'seats'),
  );
  expect(api.active).not.toHaveBeenCalled();
  expect(getInMemoryGuestToken()).toBeNull();
});

it('never restores seats from a mismatched seat map', async () => {
  const { api, start, state } = setup({ local: false });
  api.seats.mockReturnValueOnce(ok([{ id: seatId(3), status: 'held' }]));
  await start();
  expect(await screen.findByText('Chưa thể kiểm tra lượt giữ ghế')).toBeVisible();
  expect(state().hold).toBeNull();
  await userEvent.click(button('Thử lại'));
  expect(await screen.findByText('D4')).toBeVisible();
});

it('retains the draft and checks both old ticket and off-page combo prices on Back', async () => {
  const { start, api, click, open, back, state, hold } = setup();
  await start();
  await waitFor(() => expect(button('Tiếp tục')).toBeEnabled());
  await click('Tiếp tục');
  fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'An' } });
  await back();
  api.detail.mockReturnValueOnce(ok({ ...show, pricing: { basePrice: 85000 } }));
  api.combo.mockReturnValueOnce(ok({ ...combo, price: 80000 }));
  await open();
  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent(
      /75.000 ₫ thành 85.000 ₫.*65.000 ₫ thành 80.000 ₫.*165.000 ₫/,
    ),
  );
  expect(screen.getByLabelText(/Họ và tên/)).toHaveValue('An');
  expect(state().hold.expiresAt).toBe(hold.expiresAt);
  expect(api.release).not.toHaveBeenCalled();
  expect(api.active).toHaveBeenCalledTimes(1);
  expect(api.seats).not.toHaveBeenCalled();
});

it('requires removal of an inactive saved combo before continuing', async () => {
  const { start, api } = setup();
  api.combo.mockReturnValueOnce(ok({ ...combo, isActive: false }));
  await start();
  expect(await screen.findByRole('button', { name: 'Bỏ khỏi đơn: Solo' })).toBeVisible();
  expect(button(/^Tiếp tục/)).toBeDisabled();
});

it('allows ticket-only checkout after a failed saved combo check', async () => {
  const { start, api, click } = setup();
  api.combo.mockReturnValueOnce(error(500, 'INTERNAL_SERVER_ERROR'));
  await start();
  await screen.findByText('Kiểm tra lại');
  expect(button(/^Tiếp tục/)).toBeDisabled();
  await click(/Giảm một phần/);
  expect(button(/^Tiếp tục/)).toBeEnabled();
});

it.each([204, 404])(
  'requires explicit confirmation before changing seats and handles %s',
  async (status) => {
    const { api, state, click, start } = setup();
    if (status === 404) api.release.mockReturnValueOnce(error(404, 'HOLD_NOT_FOUND'));
    await start();
    await click('Đổi ghế');
    await click('Giữ nguyên');
    expect(api.release).not.toHaveBeenCalled();
    await click('Đổi ghế');
    await click('Xác nhận nhả ghế');
    expect(await screen.findByText('SeatMap')).toBeVisible();
    expect(api.release).toHaveBeenCalledTimes(1);
    const [opts, url] = api.release.mock.calls[0];
    expect(url).toMatch('/seat-holds/' + holdId);
    expect(opts.body).toBeUndefined();
    expect(opts.headers.get('X-Guest-Token')).toBe('fixture');
    expect(state().hold).toBeNull();
    expect(state().combos[combo.id].quantity).toBe(1);
  },
);

it('does not navigate or clear the hold on a failed release', async () => {
  const { api, state, click, start, hold } = setup();
  api.release.mockReturnValueOnce(error(500, 'INTERNAL_SERVER_ERROR'));
  await start();
  await click('Đổi ghế');
  await click('Xác nhận nhả ghế');
  expect(await screen.findByText(/Chưa thể xác nhận nhả ghế/)).toBeVisible();
  expect(state().hold).toEqual(hold);
});

it('does not release a different showtime automatically', async () => {
  const { start, api, click } = setup({ other: true });
  await start();
  expect(await screen.findByRole('link', { name: 'Tiếp tục suất đang giữ' })).toHaveAttribute(
    'href',
    path,
  );
  expect(api.release).not.toHaveBeenCalled();
  await click('Chọn suất này');
  await click('Xác nhận nhả ghế');
  expect(await screen.findByText('SeatMap')).toBeVisible();
});

it('keeps transfer alive outside Checkout and only sends both credentials to PUT', async () => {
  const { api, state, click, start, back, hold } = setup();
  let finish;
  api.put.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await start();
  await screen.findByText('D4');
  await click('Đăng nhập');
  await back();
  expect(state().holdTransfer).toBe('pending');
  const [opts, url] = api.put.mock.calls[0];
  expect(url).toMatch('/seat-holds/' + holdId + '/owner');
  expect(opts.method).toBe('PUT');
  expect(opts.headers.get('Authorization')).toBe('Bearer jwt');
  expect(opts.headers.get('X-Guest-Token')).toBe('fixture');
  expect(opts.body).toBeUndefined();
  await act(async () => finish(ok(hold)));
  expect(state().holdTransfer).toBe('idle');
  expect(state().hold).toEqual(hold);
  expect(getInMemoryGuestToken()).toBeNull();
  expect(api.active).not.toHaveBeenCalled();
});

it('verifies a lost PUT response with JWT alone before asking to retry', async () => {
  const { api, state, click, start, hold } = setup();
  api.put.mockRejectedValueOnce(new TypeError('offline'));
  await start();
  await click('Đăng nhập');
  await waitFor(() => expect(state().holdTransfer).toBe('idle'));
  expect(api.active).toHaveBeenCalledTimes(1);
  expect(api.active.mock.calls[0][0].headers.has('X-Guest-Token')).toBe(false);
  expect(state().hold).toEqual(hold);
});

it('allows manual retry when both PUT and verification fail', async () => {
  const { api, click, start, state } = setup();
  api.put.mockRejectedValueOnce(new TypeError('offline'));
  api.active.mockRejectedValueOnce(new TypeError('offline'));
  await start();
  await click('Đăng nhập');
  await click('Thử lại');
  await waitFor(() => expect(state().holdTransfer).toBe('idle'));
  expect(api.put).toHaveBeenCalledTimes(2);
});

it.each([true, false])('resolves two holds with explicit account release = %s', async (release) => {
  const { api, click, start, state, hold } = setup();
  const account = { ...hold, holdId: seatId(3) };
  api.put.mockReturnValueOnce(error(409, 'ACTIVE_HOLD_EXISTS'));
  api.active.mockImplementation(() => ok(account));
  await start();
  await click('Đăng nhập');
  expect(await screen.findByText('Tài khoản đã có lượt giữ ghế')).toBeVisible();
  expect(api.release).not.toHaveBeenCalled();
  if (release) {
    await click('Dùng lượt của khách');
    await click('Xác nhận nhả ghế');
    expect(api.release.mock.calls[0][1]).toMatch('/seat-holds/' + account.holdId);
    expect(api.put).toHaveBeenCalledTimes(2);
  } else await click('Dùng lượt của tài khoản');
  await waitFor(() => expect(state().hold?.holdId).toBe(release ? holdId : account.holdId));
  expect(api.release).toHaveBeenCalledTimes(release ? 1 : 0);
});

it('ignores an old transfer after switching accounts and clears personal data and cache', async () => {
  const { api, auth, click, start, state, hold, client } = setup();
  let finish;
  api.put.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await start();
  await click('Đăng nhập');
  client.setQueryData(['seat-holds', 'active', 'customer:customer'], hold);
  act(() => auth().setSession({ ...member, id: 'other' }, 'next'));
  await act(async () => finish(ok(hold)));
  expect(state().hold).toBeNull();
  expect(state().customerInfo).toBeNull();
  expect(state().combos).toEqual({});
  expect(client.getQueryData(['seat-holds', 'active', 'customer:customer'])).toBeUndefined();
});

it('rejects incomplete restoration and drops another showtime draft', () => {
  const hold = holdAction([seat]).payload;
  const state = { ...initialBookingState, showtimeId: seatId(1), customerInfo: { fullName: 'An' } };
  const restore = (selectedSeats) =>
    bookingReducer(state, { type: 'RESTORE_HOLD', payload: { hold, selectedSeats } });
  expect(restore([])).toBe(state);
  expect(restore([seat]).customerInfo).toBeNull();
});

it('blocks stale pricing while a resumed checkout is still fetching the showtime', async () => {
  const { start, api, back, open } = setup();
  await start();
  await waitFor(() => expect(button('Tiếp tục')).toBeEnabled());
  await back();
  let finish;
  api.detail.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await open();
  expect(await screen.findByText('Đang tải thông tin suất chiếu…')).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Tiếp tục/ })).not.toBeInTheDocument();
  await act(async () => finish(ok(show)));
  await waitFor(() => expect(button('Tiếp tục')).toBeEnabled());
});

it('does not offer to release an expired Guest hold on a conflicting account', async () => {
  const { api, click, start, hold, state } = setup();
  api.put.mockReturnValueOnce(error(409, 'ACTIVE_HOLD_EXISTS'));
  api.active.mockImplementation(() => ok({ ...hold, holdId: seatId(2) }));
  await start();
  await click('Đăng nhập');
  await click('Dùng lượt của khách');
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 601000);
  try {
    fireEvent.click(button('Xác nhận nhả ghế'));
    await act(async () => {});
    expect(api.release).not.toHaveBeenCalled();
    expect(state().holdTransfer).not.toBe('pending');
  } finally {
    now.mockRestore();
  }
});

it('resolves an expired guest token using an already transferred matching hold', async () => {
  const { api, start, click, hold, state } = setup();
  api.put.mockReturnValueOnce(error(401, 'GUEST_TOKEN_EXPIRED'));
  await start();
  await click('Đăng nhập');
  await waitFor(() => expect(state().holdTransfer).toBe('idle'));
  expect(state().hold).toEqual(hold);
  expect(api.active).toHaveBeenCalledTimes(1);
  expect(getInMemoryGuestToken()).toBeNull();
});

it('disables another release during Retry-After', async () => {
  const { api, start, click } = setup();
  api.release.mockReturnValueOnce(
    Response.json(
      { error: { code: 'RATE_LIMITED' } },
      { status: 429, headers: { 'Retry-After': '10' } },
    ),
  );
  await start();
  await click('Đổi ghế');
  await click('Xác nhận nhả ghế');
  await screen.findByText(/Bạn thao tác quá nhanh/);
  expect(button('Đổi ghế')).toBeDisabled();
});
it('aborts release on unmount without redirecting the next page', async () => {
  const { api, start, click, back } = setup();
  let finish;
  api.release.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await start();
  await click('Đổi ghế');
  await click('Xác nhận nhả ghế');
  await back();
  expect(api.release.mock.calls[0][0].signal.aborted).toBe(true);
  await act(async () => finish(new Response(null, { status: 204 })));
  expect(screen.getByText('SeatMap')).toBeVisible();
});
it('does not recover an expired active reply or poll for seats after it', async () => {
  const { api, start, hold, state } = setup({ local: false });
  api.active.mockReturnValueOnce(
    ok({ ...hold, expiresAt: new Date(Date.now() - 1).toISOString() }),
  );
  await start();
  expect(await screen.findByRole('link', { name: 'Chọn lại ghế' })).toBeVisible();
  expect(api.seats).not.toHaveBeenCalled();
  expect(state().hold).toBeNull();
});
it('keeps the same customer on JWT refresh and resets when logging out', async () => {
  const { api, start, click, auth, state, hold } = setup();
  await start();
  await click('Đăng nhập');
  await waitFor(() => expect(state().holdTransfer).toBe('idle'));
  act(() => auth().setSession(member, 'refreshed'));
  expect(api.put).toHaveBeenCalledTimes(1);
  expect(state().hold).toEqual(hold);
  act(() => auth().clearSession());
  expect(state().hold).toBeNull();
  expect(state().combos).toEqual({});
});

it('verifies a lost DELETE response and never deletes a replacement hold', async () => {
  const { api, start, click, hold, state } = setup();
  api.release.mockRejectedValueOnce(new TypeError('offline'));
  api.active.mockReturnValueOnce(ok({ ...hold, holdId: seatId(8) }));
  await start();
  await click('Đổi ghế');
  await click('Xác nhận nhả ghế');
  expect(await screen.findByText('SeatMap')).toBeVisible();
  expect(api.release).toHaveBeenCalledTimes(1);
  expect(api.active).toHaveBeenCalledTimes(1);
  expect(state().hold).toBeNull();
});
it('blocks payment when both release and verification lost their responses', async () => {
  const { api, start, click } = setup();
  api.release.mockRejectedValueOnce(new TypeError('offline'));
  api.active.mockRejectedValueOnce(new TypeError('offline'));
  await start();
  await waitFor(() => expect(button('Tiếp tục')).toBeEnabled());
  await click('Tiếp tục');
  await click('Đổi ghế');
  await click('Xác nhận nhả ghế');
  expect(await screen.findByText(/Chưa thể xác nhận nhả ghế/)).toBeVisible();
  expect(button(/^Thanh toán/)).toBeDisabled();
  expect(button('Đổi ghế')).toBeEnabled();
});
it('does not query active until Auth finishes restoring the customer on reload', async () => {
  let resolveSession;
  const hold = holdAction([seat]).payload;
  const active = vi.fn(() => ok(hold));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      if (url.endsWith('/auth/refresh'))
        return new Promise((resolve) => {
          resolveSession = resolve;
        });
      if (url.endsWith('/active')) return active(options);
      if (url.endsWith('/seats'))
        return ok([
          { id: seat.id, rowLabel: 'D', colNumber: 4, seatType: 'normal', status: 'held' },
        ]);
      if (url.includes('/combos?'))
        return Response.json({
          data: [],
          pagination: { page: 1, pageSize: 4, total: 0, totalPages: 0 },
        });
      return ok(show);
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <BookingProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/showtimes/:showtimeId/checkout" element={<CheckoutShowtimePage />} />
            </Routes>
          </MemoryRouter>
        </BookingProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  expect(active).not.toHaveBeenCalled();
  await act(async () => resolveSession(Response.json({ user: member, accessToken: 'jwt' })));
  expect(await screen.findByText('D4')).toBeVisible();
  expect(active).toHaveBeenCalledTimes(1);
});

it('never extends a repeated hold on Back or restore', () => {
  const original = holdAction([seat]).payload;
  const state = {
    ...initialBookingState,
    hold: original,
    selectedSeats: [seat],
    showtimeId: showId,
    step: 'checkout',
  };
  const replay = {
    ...original,
    expiresAt: new Date(Date.parse(original.expiresAt) + 60000).toISOString(),
  };
  for (const action of [
    { type: 'SET_HOLD', payload: replay },
    { type: 'RESTORE_HOLD', payload: { hold: replay, selectedSeats: [seat] } },
  ]) {
    const next = bookingReducer(state, action);
    expect(next.hold.expiresAt).toBe(original.expiresAt);
    expect(next.step).toBe('checkout');
  }
});
it('does not mistake another hold on the same seat for the active hold', async () => {
  const { api, start, state } = setup({ local: false });
  api.seats.mockReturnValueOnce(
    ok([
      {
        id: seat.id,
        rowLabel: 'D',
        colNumber: 4,
        seatType: 'normal',
        status: 'held',
        expiresAt: '2099-12-20T12:10:00.000Z',
      },
    ]),
  );
  await start();
  expect(await screen.findByText('Chưa thể kiểm tra lượt giữ ghế')).toBeVisible();
  expect(state().hold).toBeNull();
});

it('drops the old Guest draft on renewal while keeping the new hold', async () => {
  const { start, click, back, open, state, dispatch, hold } = setup();
  await start();
  await waitFor(() => expect(button('Tiếp tục')).toBeEnabled());
  await click('Tiếp tục');
  fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'An' } });
  expect(state().customerInfo.fullName).toBe('An');
  await back();
  act(() => dispatch({ type: 'CLEAR_HOLD', payload: { holdId } }));
  expect(state().customerInfo.fullName).toBe('An');
  const next = { ...hold, holdId: seatId(8) };
  act(() => {
    setInMemoryGuestToken('next-guest');
    dispatch({ type: 'SET_HOLD', payload: next });
  });
  expect(state()).toMatchObject({
    hold: next,
    customerInfo: null,
    acceptedPricing: null,
    step: 'combos',
  });
  expect(state().combos).toEqual({});
  await open();
  await click('Tiếp tục không chọn bắp nước');
  expect(screen.getByLabelText(/Họ và tên/)).toHaveValue('');
});

it('blocks a released hold on direct reentry after a failed active lookup', async () => {
  const { start, back, open, api, state, click } = setup({ guest: false });
  await start();
  await screen.findByText('D4');
  await back();
  api.active.mockClear();
  api.active.mockReturnValueOnce(error(500, 'INTERNAL_SERVER_ERROR')).mockReturnValueOnce(ok(null));
  await open();
  await screen.findByText('Chưa thể kiểm tra lượt giữ ghế');
  expect(state().hold.holdId).toBe(holdId);
  expect(screen.queryByText('D4')).toBeNull();
  await click('Thử lại');
  await screen.findByText('Không còn lượt giữ ghế cho phiên này');
  await waitFor(() => expect(state().hold).toBeNull());
  expect(screen.queryByRole('button', { name: /^Tiếp tục/ })).toBeNull();
  expect(api.release).not.toHaveBeenCalled();
});

it('restores a replacement hold on direct reentry without releasing either hold', async () => {
  const { start, back, open, api, state, hold } = setup({ guest: false });
  await start();
  await screen.findByText('D4');
  await back();
  const next = { ...hold, holdId: seatId(8), seatIds: [seatId(2)] };
  api.active.mockReturnValueOnce(ok(next));
  api.seats.mockReturnValueOnce(
    ok([
      {
        id: seatId(2),
        rowLabel: 'A',
        colNumber: 3,
        seatType: 'normal',
        status: 'held',
        expiresAt: next.expiresAt,
      },
    ]),
  );
  await open();
  await screen.findByText('A3');
  expect(state().hold).toEqual(next);
  expect(state().step).toBe('combos');
  expect(api.release).not.toHaveBeenCalled();
});

const bookingCode = 'K7M4Q9XT2P';
function createdBooking(seatSubtotal = 75000, comboSubtotal = 65000) {
  return Response.json(
    {
      data: {
        bookingId: seatId(9),
        bookingCode,
        status: 'pending_payment',
        seatSubtotal,
        comboSubtotal,
        totalAmount: seatSubtotal + comboSubtotal,
        paymentUrl: null,
        paymentExpiresAt: null,
      },
    },
    { status: 201 },
  );
}
async function readyToBook(guest = true) {
  vi.stubEnv('VITE_PAYMENT_ORIGIN', 'https://payment.example.com');
  const fixture = setup({ guest, realBooking: true });
  const { start, click } = fixture;
  await start();
  await waitFor(() => expect(button('Tiếp tục')).toBeEnabled());
  await click('Tiếp tục');
  if (guest) {
    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: 'An' } });
    fireEvent.change(screen.getByLabelText(/Email nhận vé/), {
      target: { value: 'an@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: '0901234567' } });
  }
  return fixture;
}
it('booking: submits the Guest order once and clears a consumed hold even with a null payment URL', async () => {
  const { api, state, click } = await readyToBook();
  const { promise, resolve } = Promise.withResolvers();
  api.book.mockReturnValueOnce(promise);
  await click(/^Thanh toán/);
  expect(button('Đang xử lý…')).toBeDisabled();
  fireEvent.click(button('Đang xử lý…'));
  expect(api.book).toHaveBeenCalledTimes(1);
  const [opts] = api.book.mock.calls[0];
  expect(opts.method).toBe('POST');
  expect(opts.headers.get('Idempotency-Key')).toMatch(/^[a-f0-9-]{36}$/);
  expect(JSON.parse(opts.body)).toEqual({
    holdId,
    guest: { fullName: 'An', email: 'an@example.com', phone: '0901234567' },
    combos: [{ comboId: combo.id, quantity: 1 }],
    expectedTotalAmount: 140000,
  });
  await act(async () => resolve(createdBooking()));
  expect(await screen.findByText(bookingCode)).toBeVisible();
  expect(screen.getByText(/Đã tạo đơn vé. Đang chờ thanh toán/)).toBeVisible();
  expect(state().hold).toBeNull();
  expect(state().customerInfo).toBeNull();
  expect(api.release).not.toHaveBeenCalled();
});
it('booking: replays after navigation and expiry before checking active, without a second order', async () => {
  const { api, click, back, open, hold } = await readyToBook(false);
  api.book.mockRejectedValueOnce(new TypeError('offline')).mockReturnValueOnce(createdBooking());
  await click(/^Thanh toán/);
  await screen.findByText('Kiểm tra lại đơn');
  await back();
  api.active.mockClear();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(hold.expiresAt) + 2000);
  try {
    await open();
    await click('Kiểm tra lại đơn');
    await screen.findByText(bookingCode);
    expect(api.active).not.toHaveBeenCalled();
    const [first, second] = api.book.mock.calls.map(([o]) => o);
    expect(second.body).toBe(first.body);
    expect(second.headers.get('Idempotency-Key')).toBe(first.headers.get('Idempotency-Key'));
    expect(second.headers.get('Authorization')).toBe('Bearer jwt');
    expect(JSON.parse(second.body)).not.toHaveProperty('guest');
  } finally {
    clock.mockRestore();
  }
});
it('booking: accepts a late 201 on another route without redirecting', async () => {
  const { api, click, back, open, state } = await readyToBook();
  const { promise, resolve } = Promise.withResolvers();
  api.book.mockReturnValueOnce(promise);
  await click(/^Thanh toán/);
  await back();
  await act(async () => resolve(createdBooking()));
  expect(screen.getByText('SeatMap')).toBeVisible();
  expect(state().hold).toBeNull();
  await open();
  await screen.findByText(bookingCode);
  expect(api.book).toHaveBeenCalledTimes(1);
});
it('booking: ignores a late receipt after switching accounts', async () => {
  const { api, click, auth, state } = await readyToBook(false);
  const { promise, resolve } = Promise.withResolvers();
  api.book.mockReturnValueOnce(promise);
  await click(/^Thanh toán/);
  api.active.mockReturnValueOnce(ok(null));
  act(() => auth().setSession({ ...member, id: 'other' }, 'other'));
  await act(async () => resolve(createdBooking()));
  expect(state().order).toBeNull();
  expect(screen.queryByText(bookingCode)).toBeNull();
});
it('booking: refreshes both ticket and selected combo prices and waits for a new confirmation', async () => {
  const { api, click } = await readyToBook(false);
  api.book
    .mockReturnValueOnce(
      Response.json(
        {
          error: {
            code: 'PRICE_CHANGED',
            details: { seatSubtotal: 85000, comboSubtotal: 80000, totalAmount: 165000 },
          },
        },
        { status: 409 },
      ),
    )
    .mockReturnValueOnce(createdBooking(85000, 80000));
  api.detail.mockReturnValueOnce(ok({ ...show, pricing: { basePrice: 85000 } }));
  api.combo.mockReturnValueOnce(ok({ ...combo, price: 80000 }));
  await click(/^Thanh toán/);
  await waitFor(() => expect(button(/^Thanh toán 165/)).toBeEnabled());
  expect(api.book).toHaveBeenCalledTimes(1);
  await click(/^Thanh toán 165/);
  await screen.findByText(bookingCode);
  const [first, second] = api.book.mock.calls.map(([o]) => o);
  expect(second.headers.get('Idempotency-Key')).not.toBe(first.headers.get('Idempotency-Key'));
  expect(JSON.parse(second.body).expectedTotalAmount).toBe(165000);
});
it('booking: shows validation next to the Guest field and submits corrections with a new key', async () => {
  const { api, click } = await readyToBook();
  api.book
    .mockReturnValueOnce(
      Response.json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            details: {
              fieldErrors: { 'guest.email': ['Email cần sửa'], guest: ['Lỗi nhóm Guest'] },
              formErrors: ['Lỗi toàn form'],
            },
          },
        },
        { status: 422 },
      ),
    )
    .mockReturnValueOnce(createdBooking());
  await click(/^Thanh toán/);
  await screen.findByText('Email cần sửa');
  expect(screen.queryByText('Lỗi nhóm Guest')).toBeNull();
  expect(screen.queryByText('Lỗi toàn form')).toBeNull();
  fireEvent.change(screen.getByLabelText(/Email nhận vé/), {
    target: { value: 'next@example.com' },
  });
  await click(/^Thanh toán/);
  await screen.findByText(bookingCode);
  expect(api.book.mock.calls[0][0].headers.get('Idempotency-Key')).not.toBe(
    api.book.mock.calls[1][0].headers.get('Idempotency-Key'),
  );
});
it.each([
  [true, ['Vui lòng nhập thông tin liên hệ'], ['Lỗi toàn form'], 'Vui lòng nhập thông tin liên hệ'],
  [true, [], ['Kiểm tra lại đơn vé'], 'Kiểm tra lại đơn vé'],
  [false, ['Lỗi nhóm Guest'], ['Đơn không hợp lệ'], 'Đơn không hợp lệ'],
  [true, ['  '], [null, ''], 'Chưa thể xác nhận đơn vé. Vui lòng thử lại.'],
])(
  'booking: 422 guest=%s group=%j form=%j shows %s',
  async (guest, group, formErrors, expected) => {
    const { api, click, state } = await readyToBook(guest);
    const details = { fieldErrors: { guest: group }, formErrors };
    api.book.mockReturnValueOnce(
      Response.json({ error: { code: 'VALIDATION_ERROR', details } }, { status: 422 }),
    );
    await click(/^Thanh toán/);
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(state().hold.holdId).toBe(holdId);
    expect(button(/^Thanh toán/)).toBeEnabled();
    expect(api.book).toHaveBeenCalledTimes(1);
    expect(api.payment).not.toHaveBeenCalled();
    if (guest) {
      expect(screen.getByLabelText(/Họ và tên/)).toHaveValue('An');
      expect(screen.getByLabelText(/Email nhận vé/)).toHaveValue('an@example.com');
      expect(screen.getByLabelText(/Số điện thoại/)).toHaveValue('0901234567');
    }
  },
);

it('booking: removes a rejected combo before resubmitting', async () => {
  const { api, click } = await readyToBook(false);
  api.book
    .mockReturnValueOnce(
      Response.json(
        { error: { code: 'COMBO_UNAVAILABLE', details: { comboIds: [combo.id] } } },
        { status: 409 },
      ),
    )
    .mockReturnValueOnce(createdBooking(75000, 0));
  await click(/^Thanh toán/);
  await click(/Bỏ khỏi đơn/);
  await click('Tiếp tục không chọn bắp nước');
  await click(/^Thanh toán/);
  await screen.findByText(bookingCode);
  expect(JSON.parse(api.book.mock.calls[1][0].body).combos).toEqual([]);
});
it.each([
  [409, 'HOLD_EXPIRED'],
  [404, 'HOLD_NOT_FOUND'],
  [409, 'SHOWTIME_NOT_ON_SALE'],
])('booking: blocks stale checkout after %s %s', async (status, code) => {
  const { api, click, state } = await readyToBook(false);
  api.book.mockReturnValueOnce(error(status, code));
  await click(/^Thanh toán/);
  await screen.findByRole('link', {
    name: code === 'SHOWTIME_NOT_ON_SALE' ? 'Chọn suất khác' : 'Chọn lại ghế',
  });
  expect(state().hold).toBeNull();
  expect(api.release).not.toHaveBeenCalled();
});
it.each([
  [429, 'RATE_LIMITED'],
  [409, 'REQUEST_IN_PROGRESS'],
])('booking: respects Retry-After for %s %s', async (status, code) => {
  const { api, click } = await readyToBook(false);
  api.book.mockReturnValueOnce(
    Response.json({ error: { code } }, { status, headers: { 'Retry-After': '10' } }),
  );
  await click(/^Thanh toán/);
  expect(await screen.findByRole('button', { name: /Thử lại sau/ })).toBeDisabled();
  expect(api.book).toHaveBeenCalledTimes(1);
});

it('booking: blocks a stale quote after 409 and rechecks without posting again', async () => {
  const { api, click } = await readyToBook(false);
  api.book.mockReturnValueOnce(
    Response.json(
      {
        error: {
          code: 'PRICE_CHANGED',
          details: { seatSubtotal: 85000, comboSubtotal: 65000, totalAmount: 150000 },
        },
      },
      { status: 409 },
    ),
  );
  await click(/^Thanh toán/);
  await screen.findByRole('button', { name: 'Tải lại giá' });
  expect(button(/^Thanh toán/)).toBeDisabled();
  api.detail.mockReturnValueOnce(ok({ ...show, pricing: { basePrice: 85000 } }));
  await click('Tải lại giá');
  await waitFor(() => expect(button(/^Thanh toán 150/)).toBeEnabled());
  expect(api.book).toHaveBeenCalledTimes(1);
});
it('booking: retains the same key through 500 and a second lost response', async () => {
  const { api, click } = await readyToBook();
  api.book
    .mockReturnValueOnce(error(500, 'INTERNAL_SERVER_ERROR'))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockReturnValueOnce(createdBooking());
  await click(/^Thanh toán/);
  await click('Kiểm tra lại đơn');
  await click('Kiểm tra lại đơn');
  await screen.findByText(bookingCode);
  expect(api.book).toHaveBeenCalledTimes(3);
  expect(new Set(api.book.mock.calls.map(([o]) => o.headers.get('Idempotency-Key'))).size).toBe(1);
  expect(new Set(api.book.mock.calls.map(([o]) => o.body)).size).toBe(1);
});
it('booking: accepts a non-null payment link without starting another payment session', async () => {
  const { api, click, state } = await readyToBook(false);
  const result = await createdBooking().json();
  result.data.paymentUrl = 'https://payment.example.com/pay/demo-session';
  result.data.paymentExpiresAt = new Date(Date.now() + 60000).toISOString();
  api.book.mockReturnValueOnce(Response.json(result, { status: 201 }));
  await click(/^Thanh toán/);
  await screen.findByText(bookingCode);
  await waitFor(() => expect(api.redirect).toHaveBeenCalledWith(result.data.paymentUrl));
  expect(state().order.receipt).toEqual(result.data);
  expect(fetch.mock.calls.some(([url]) => url.includes('payment-sessions'))).toBe(false);
});
it('booking: reentry while POST is pending waits instead of restoring a consumed hold', async () => {
  const { api, click, back, open } = await readyToBook();
  const { promise, resolve } = Promise.withResolvers();
  api.book.mockReturnValueOnce(promise);
  await click(/^Thanh toán/);
  await back();
  await open();
  expect(await screen.findByText(/Đang chờ kết quả đặt vé/)).toBeVisible();
  expect(api.active).not.toHaveBeenCalled();
  await act(async () => resolve(createdBooking()));
  await screen.findByText(bookingCode);
  expect(api.book).toHaveBeenCalledTimes(1);
});

const paymentUrl = 'https://payment.example.com/pay/current';
function session(overrides = {}) {
  return {
    bookingId: seatId(9),
    paymentUrl,
    paymentExpiresAt: new Date(Date.now() + 60000).toISOString(),
    ...overrides,
  };
}
async function withPayment(overrides = {}) {
  const result = await createdBooking().json();
  Object.assign(result.data, session(overrides));
  return Response.json(result, { status: 201 });
}
it.each([true, false])(
  'payment: opens the same order via Core with correct credentials, guest=%s',
  async (guest) => {
    const { api, click, state } = await readyToBook(guest);
    api.book.mockReturnValueOnce(createdBooking());
    api.payment.mockReturnValueOnce(
      Response.json({ data: session() }, { status: guest ? 201 : 200 }),
    );
    await click(/^Thanh toán/);
    await waitFor(() => expect(api.redirect).toHaveBeenCalledWith(paymentUrl));
    expect(api.payment).toHaveBeenCalledTimes(1);
    const [url, options] = api.payment.mock.calls[0];
    expect(url).toMatch('/bookings/' + seatId(9) + '/payment-sessions');
    expect(options.method).toBe('POST');
    expect(options.headers.has('Idempotency-Key')).toBe(false);
    expect(options.body).toBe(guest ? JSON.stringify({ contact: 'an@example.com' }) : undefined);
    expect(options.headers.get('Authorization')).toBe(guest ? null : 'Bearer jwt');
    expect(options.headers.has('X-Guest-Token')).toBe(false);
    expect(api.book.mock.calls[0][0].headers.get('X-Guest-Token')).toBe(guest ? 'fixture' : null);
    expect(state().customerInfo).toBeNull();
    expect(state().order.contact).toBe(guest ? 'an@example.com' : undefined);
    expect(screen.getByRole('link', { name: 'Tra cứu vé' })).toHaveAttribute(
      'href',
      '/lookup?bookingCode=' + bookingCode,
    );
    expect(api.book).toHaveBeenCalledTimes(1);
  },
);
it('payment: a Guest 401 does not refresh JWT or retry until the Guest asks', async () => {
  const { api, click } = await readyToBook();
  api.book.mockReturnValueOnce(createdBooking());
  api.payment.mockReturnValueOnce(error(401, 'UNAUTHORIZED'));
  await click(/^Thanh toán/);
  await screen.findByRole('alert');
  expect(api.refresh).not.toHaveBeenCalled();
  expect(api.payment).toHaveBeenCalledTimes(1);
  expect(api.redirect).not.toHaveBeenCalled();

  await click('Thử lại thanh toán');
  await waitFor(() => expect(api.redirect).toHaveBeenCalledWith(paymentUrl));
  expect(api.payment).toHaveBeenCalledTimes(2);
  for (const [url, options] of api.payment.mock.calls) {
    expect(url).toMatch('/bookings/' + seatId(9) + '/payment-sessions');
    expect(options.body).toBe(JSON.stringify({ contact: member.email }));
    expect(options.headers.has('Authorization')).toBe(false);
    expect(options.headers.has('X-Guest-Token')).toBe(false);
  }
  expect(api.book).toHaveBeenCalledTimes(1);
});

it.each(['immediate', 'delayed'])(
  'payment: a Customer 401 refreshes JWT once and opens the %s retry response',
  async (timing) => {
    const { api, click } = await readyToBook(false);
    api.book.mockReturnValueOnce(createdBooking());
    const { promise, resolve } = Promise.withResolvers();
    api.payment.mockReturnValueOnce(error(401, 'INVALID_TOKEN'));
    if (timing === 'delayed') api.payment.mockReturnValueOnce(promise);
    await click(/^Thanh toán/);
    await waitFor(() => expect(api.payment).toHaveBeenCalledTimes(2));
    if (timing === 'delayed') await act(async () => resolve(ok(session())));
    await waitFor(() => expect(api.redirect).toHaveBeenCalledWith(paymentUrl));
    expect(api.redirect).toHaveBeenCalledTimes(1);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(api.payment).toHaveBeenCalledTimes(2);
    const [[url, first], [retryUrl, retry]] = api.payment.mock.calls;
    expect(retryUrl).toBe(url);
    expect(first.headers.get('Authorization')).toBe('Bearer jwt');
    expect(retry.headers.get('Authorization')).toBe('Bearer renewed');
    expect(retry.headers.has('X-Guest-Token')).toBe(false);
    expect(retry.body).toBeUndefined();
    expect(api.book).toHaveBeenCalledTimes(1);
  },
);

it('payment: shows an immediate expiry error after refreshing the Customer JWT', async () => {
  const { api, click } = await readyToBook(false);
  api.book.mockReturnValueOnce(createdBooking());
  api.payment
    .mockReturnValueOnce(error(401, 'INVALID_TOKEN'))
    .mockReturnValueOnce(error(409, 'BOOKING_EXPIRED'));
  await click(/^Thanh toán/);
  expect(await screen.findByRole('alert')).toHaveTextContent('Đơn đã hết hạn');
  expect(api.redirect).not.toHaveBeenCalled();
  expect(api.payment).toHaveBeenCalledTimes(2);
});

it('payment: ignores an immediate result if refresh changes the account', async () => {
  const { api, click, auth } = await readyToBook(false);
  api.book.mockReturnValueOnce(createdBooking());
  api.refresh.mockReturnValueOnce(
    Response.json({ user: { ...member, id: 'other' }, accessToken: 'other-jwt' }),
  );
  api.active.mockReturnValueOnce(ok(null));
  api.payment.mockReturnValueOnce(error(401, 'INVALID_TOKEN'));
  await click(/^Thanh toán/);
  await waitFor(() => expect(auth().user.id).toBe('other'));
  expect(api.redirect).not.toHaveBeenCalled();
  expect(screen.queryByText(bookingCode)).toBeNull();
});

it('payment: replaces a booking URL from another origin before redirecting a Guest', async () => {
  const { api, click } = await readyToBook();
  api.book.mockReturnValueOnce(await withPayment({ paymentUrl: 'https://other.example/pay/1' }));
  await click(/^Thanh toán/);
  await waitFor(() => expect(api.redirect).toHaveBeenCalledTimes(1));
  expect(api.redirect).toHaveBeenCalledWith(paymentUrl);
  expect(api.payment).toHaveBeenCalledTimes(1);
  expect(api.payment.mock.calls[0][0]).toMatch('/bookings/' + seatId(9) + '/payment-sessions');
  expect(api.book).toHaveBeenCalledTimes(1);
});

it('payment: blocks a session URL from another origin and lets the Customer retry', async () => {
  const { api, click } = await readyToBook(false);
  api.book.mockReturnValueOnce(createdBooking());
  api.payment.mockReturnValueOnce(
    ok(session({ paymentUrl: 'https://payment.example.com:8443/pay/1' })),
  );
  await click(/^Thanh toán/);
  await screen.findByRole('alert');
  expect(api.redirect).not.toHaveBeenCalled();
  expect(api.payment).toHaveBeenCalledTimes(1);
  await click('Thử lại thanh toán');
  await waitFor(() => expect(api.redirect).toHaveBeenCalledWith(paymentUrl));
  expect(api.payment).toHaveBeenCalledTimes(2);
  for (const [url] of api.payment.mock.calls) {
    expect(url).toMatch('/bookings/' + seatId(9) + '/payment-sessions');
  }
  expect(api.book).toHaveBeenCalledTimes(1);
});

it('payment: a replay rechecks even a seemingly valid link and retains Guest contact', async () => {
  const { api, click } = await readyToBook();
  api.book
    .mockRejectedValueOnce(new TypeError('lost'))
    .mockReturnValueOnce(await withPayment({ paymentUrl: 'https://payment.example.com/pay/old' }));
  await click(/^Thanh toán/);
  await click('Kiểm tra lại đơn');
  await waitFor(() => expect(api.redirect).toHaveBeenCalledWith(paymentUrl));
  expect(api.payment).toHaveBeenCalledTimes(1);
  expect(api.payment.mock.calls[0][1].body).toBe(JSON.stringify({ contact: 'an@example.com' }));
});
it('payment: after returning from a failed session, waits for consent and asks Core for a new link', async () => {
  const { api, click, back, open } = await readyToBook(false);
  const old = 'https://payment.example.com/pay/old';
  api.book.mockReturnValueOnce(await withPayment({ paymentUrl: old }));
  await click(/^Thanh toán/);
  await waitFor(() => expect(api.redirect).toHaveBeenCalledWith(old));
  await back();
  await open();
  expect(api.redirect).toHaveBeenCalledTimes(1);
  expect(api.payment).not.toHaveBeenCalled();
  await click('Tiếp tục thanh toán');
  await waitFor(() => expect(api.redirect).toHaveBeenLastCalledWith(paymentUrl));
  expect(api.book).toHaveBeenCalledTimes(1);
  expect(api.release).not.toHaveBeenCalled();
});
it('payment: an expired session gets replaced before navigating', async () => {
  const { api, click } = await readyToBook();
  api.book.mockReturnValueOnce(await withPayment({ paymentExpiresAt: '2020-01-01T00:00:00Z' }));
  await click(/^Thanh toán/);
  await waitFor(() => expect(api.redirect).toHaveBeenCalledWith(paymentUrl));
  expect(api.payment).toHaveBeenCalledTimes(1);
});
it.each([
  ['BOOKING_EXPIRED', 'Đơn đã hết hạn'],
  ['BOOKING_NOT_PAYABLE', 'Đơn không còn chờ'],
  ['SHOWTIME_NOT_ON_SALE', 'Suất chiếu đã ngừng'],
  ['BOOKING_NOT_FOUND', 'Không tìm thấy đơn'],
])('payment: handles %s without creating another booking', async (code, text) => {
  const { api, click } = await readyToBook(false);
  api.book.mockReturnValueOnce(createdBooking());
  api.payment.mockReturnValueOnce(error(code === 'BOOKING_NOT_FOUND' ? 404 : 409, code));
  await click(/^Thanh toán/);
  expect(await screen.findByRole('alert')).toHaveTextContent(text);
  expect(screen.queryByRole('button', { name: /thanh toán/i })).toBeNull();
  expect(api.redirect).not.toHaveBeenCalled();
  expect(api.book).toHaveBeenCalledTimes(1);
});
it('payment: keeps Retry-After on reentry', async () => {
  const { api, click, back, open } = await readyToBook();
  api.book.mockReturnValueOnce(createdBooking());
  api.payment.mockReturnValueOnce(
    Response.json(
      { error: { code: 'RATE_LIMITED' } },
      { status: 429, headers: { 'Retry-After': '10' } },
    ),
  );
  await click(/^Thanh toán/);
  await screen.findByRole('alert');
  await back();
  await open();
  expect(await screen.findByRole('button', { name: /Thử lại sau/ })).toBeDisabled();
  expect(api.payment).toHaveBeenCalledTimes(1);
});
it('payment: retries a slow service only on demand and ignores double clicks', async () => {
  const { api, click } = await readyToBook();
  const { promise, resolve } = Promise.withResolvers();
  api.book.mockReturnValueOnce(createdBooking());
  api.payment
    .mockReturnValueOnce(error(502, 'PAYMENT_SERVICE_UNAVAILABLE'))
    .mockReturnValueOnce(promise);
  await click(/^Thanh toán/);
  await click('Thử lại thanh toán');
  const pending = await screen.findByRole('button', { name: /Đang mở trang/ });
  expect(pending).toBeDisabled();
  fireEvent.click(pending);
  await act(async () => resolve(ok(session())));
  await waitFor(() => expect(api.redirect).toHaveBeenCalledTimes(1));
  expect(api.payment).toHaveBeenCalledTimes(2);
  expect(api.book).toHaveBeenCalledTimes(1);
});
it.each(['switch', 'logout', 'leave'])('payment: no late navigation on %s', async (mode) => {
  const { api, auth, click, back } = await readyToBook(false);
  const { promise, resolve } = Promise.withResolvers();
  api.book.mockReturnValueOnce(createdBooking());
  api.payment.mockReturnValueOnce(promise);
  await click(/^Thanh toán/);
  await waitFor(() => expect(api.payment).toHaveBeenCalledTimes(1));
  if (mode === 'switch') {
    api.active.mockReturnValueOnce(ok(null));
    act(() => auth().setSession({ ...member, id: 'other' }, 'next'));
  } else if (mode === 'logout') {
    act(() => auth().clearSession());
  } else await back();
  await act(async () => resolve(ok(session())));
  expect(api.redirect).not.toHaveBeenCalled();
});
it.each([
  { bookingId: seatId(8) },
  { paymentUrl: 'about:blank' },
  { paymentExpiresAt: '2020-01-01T00:00:00Z' },
])('payment: ignores an unusable response %#', async (overrides) => {
  const { api, click } = await readyToBook();
  api.book.mockReturnValueOnce(createdBooking());
  api.payment.mockReturnValueOnce(ok(session(overrides)));
  await click(/^Thanh toán/);
  await screen.findByRole('alert');
  expect(api.redirect).not.toHaveBeenCalled();
});

function handoff() {
  const fixture = setup({ local: false });
  setInMemoryGuestToken('fixture');
  const { promise, resolve, reject } = Promise.withResolvers();
  const recover = vi.fn();
  const operation = { showtimeId: showId, selectedSeats: [seat], promise, recover };
  act(() => {
    expect(fixture.track(operation)).toBe(true);
  });
  return { ...fixture, resolve, reject, recover, operation };
}

it('handoff: ends a confirmed POST conflict after an empty Guest lookup without replay', async () => {
  const { click, state, api, reject, recover, retry } = handoff();
  recover.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(null);
  await click('Đăng nhập');
  await act(async () => reject({ status: 409, code: 'ACTIVE_HOLD_EXISTS' }));
  expect(state().holdTransfer).toBe('conflict');
  await act(async () => retry());
  expect(recover.mock.calls).toEqual([[], []]);
  expect(state().holdTransfer).toBe('idle');
  expect(getInMemoryGuestToken()).toBeNull();
  expect(api.put).not.toHaveBeenCalled();
});

it('handoff: blocks a second POST and transfers a delayed 201 exactly once after login', async () => {
  const { track, operation, click, state, api, resolve, hold } = handoff();
  expect(track(operation)).toBe(false);
  await click('Đăng nhập');
  expect(state().holdTransfer).toBe('pending');
  expect(getInMemoryGuestToken()).toBe('fixture');
  await act(async () => resolve(hold));
  await waitFor(() => expect(state().holdTransfer).toBe('idle'));
  expect(api.put).toHaveBeenCalledTimes(1);
  expect(api.put.mock.calls[0][0].headers.get('X-Guest-Token')).toBe('fixture');
  expect(state().hold).toEqual(hold);
  expect(state().selectedSeats).toEqual([seat]);
  expect(getInMemoryGuestToken()).toBeNull();
});

it('handoff: a lost response and early null only replay on explicit retry', async () => {
  const { click, state, api, reject, recover, hold, retry } = handoff();
  recover.mockResolvedValueOnce(null).mockResolvedValueOnce(hold);
  await click('Đăng nhập');
  await act(async () => reject(new TypeError('offline')));
  expect(state().holdTransfer).toBe('conflict');
  expect(recover.mock.calls).toEqual([[]]);
  expect(api.put).not.toHaveBeenCalled();
  expect(getInMemoryGuestToken()).toBe('fixture');
  await act(async () => retry());
  expect(recover.mock.calls).toEqual([[], [{ retry: true }]]);
  expect(api.put).toHaveBeenCalledTimes(1);
  expect(state().hold).toEqual(hold);
});

it('handoff: no POST sent before login never triggers replay or transfer', async () => {
  const { click, state, api, reject, recover } = handoff();
  await click('Đăng nhập');
  await act(async () => reject({ code: 'HOLD_NOT_SENT' }));
  expect(state().holdTransfer).toBe('idle');
  expect(state().hold).toBeNull();
  expect(api.put).not.toHaveBeenCalled();
  expect(recover).not.toHaveBeenCalled();
});

it('handoff: ignores a late 201 after another customer signs in', async () => {
  const { auth, click, state, api, resolve, hold } = handoff();
  await click('Đăng nhập');
  act(() => auth().setSession({ ...member, id: 'different' }, 'new'));
  await act(async () => resolve(hold));
  expect(state().holdTransfer).toBe('idle');
  expect(state().hold).toBeNull();
  expect(api.put).not.toHaveBeenCalled();
});

it('handoff: leaves normal Guest completion to SeatMap and remembers it if login unmounted the map', async () => {
  const { click, state, api, resolve, hold } = handoff();
  await act(async () => resolve(hold));
  expect(state().hold).toBeNull();
  expect(api.put).not.toHaveBeenCalled();
  await click('Đăng nhập');
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
  expect(state().hold).toEqual(hold);
});
