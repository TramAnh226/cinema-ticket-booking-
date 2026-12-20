import { showId, seatId, holdAction } from './holdFixture';
import { useEffect } from 'react';
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import CheckoutShowtimePage from '@/pages/CheckoutShowtimePage';

const id = showId;
const showtime = {
  id,
  movieTitle: 'Mùa hè bên sông',
  cinemaName: 'CineVN Quận 1',
  screenName: 'Phòng 2',
  format: '2D',
  startsAt: '2099-12-20T13:00:00Z',
  status: 'on_sale',
  pricing: { basePrice: 75000, formatSurcharge: 5000, vipMultiplier: 1.5 },
};

function SelectedSeat({ selectedId, onConfirm }) {
  const { dispatch } = useBooking();
  useEffect(() => {
    dispatch({ type: 'INIT_SHOWTIME', payload: { showtimeId: selectedId } });
    dispatch({ type: 'TOGGLE_SEAT', payload: { id: seatId(0), label: 'D4', type: 'vip' } });
    dispatch(holdAction([{ id: seatId(0) }]));
  }, [dispatch, selectedId]);
  return <CheckoutShowtimePage onConfirm={onConfirm} />;
}

function combo(n, price = 65000) {
  return {
    id: 'e607e48d-01cd-4e96-85f7-3f01ac4512c' + n,
    name: 'Combo ' + n,
    slug: 'combo-' + n,
    imageUrl: null,
    description: null,
    isActive: true,
    price,
  };
}

function comboPage(data, page = 1, total = data.length) {
  return Response.json({
    data,
    pagination: { page, pageSize: 4, total, totalPages: Math.ceil(total / 4) },
  });
}

function setup({ routeId = id, selectedId = id, cached, onConfirm } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 30000, gcTime: Infinity } },
  });
  if (cached) client.setQueryData(['showtimes', id], { data: cached });
  const request = vi.fn();
  const combos = vi.fn(async () => comboPage([]));
  vi.stubGlobal('fetch', (url, options) =>
    url.includes('/combos?') ? combos(url, options) : request(url, options),
  );
  return {
    client,
    combos,
    request,
    mount: () =>
      render(
        <QueryClientProvider client={client}>
          <BookingProvider>
            <MemoryRouter initialEntries={['/showtimes/' + routeId + '/checkout']}>
              <Routes>
                <Route
                  path="/showtimes/:showtimeId/checkout"
                  element={<SelectedSeat selectedId={selectedId} onConfirm={onConfirm} />}
                />
              </Routes>
            </MemoryRouter>
          </BookingProvider>
        </QueryClientProvider>,
      ),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('loads showtime pricing and applies the API surcharge and VIP multiplier', async () => {
  const { request, mount } = setup();
  request.mockResolvedValueOnce(Response.json({ data: showtime }));
  mount();
  expect(screen.getByRole('status')).toHaveTextContent('Đang tải');
  expect(await screen.findByText(showtime.movieTitle)).toBeVisible();
  expect(request).toHaveBeenCalledWith(
    expect.stringMatching('/showtimes/' + id + '$'),
    expect.anything(),
  );
  expect(screen.getByText('117.500 ₫', { selector: 'dd[aria-live]' })).toBeVisible();
});

it('rejects an invalid showtime ID without calling the API', () => {
  const { request, mount } = setup({ routeId: 'bad' });
  mount();
  expect(request).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: 'Chọn suất khác' })).toHaveAttribute('href', '/movies');
});

it('offers another showtime instead of retrying a 404', async () => {
  const { request, mount } = setup();
  request.mockResolvedValueOnce(
    Response.json({ error: { code: 'SHOWTIME_NOT_FOUND' } }, { status: 404 }),
  );
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('allows retry after a temporary failure without showing technical details', async () => {
  const user = userEvent.setup();
  const { request, mount } = setup();
  request
    .mockResolvedValueOnce(Response.json({ error: { message: 'db failure' } }, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ data: showtime }));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được');
  await user.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText(showtime.movieTitle)).toBeVisible();
});

it.each([
  [{ status: 'scheduled' }, 'không mở bán'],
  [{ pricing: null }, 'Chưa có giá vé'],
  [{ startsAt: '2020-01-01T00:00:00Z' }, 'đã bắt đầu'],
])('blocks unavailable showtime data %j', (change, message) => {
  setup({ cached: { ...showtime, ...change } }).mount();
  expect(screen.getByRole('alert')).toHaveTextContent(message);
  expect(screen.queryByRole('button', { name: /Tiếp tục/ })).not.toBeInTheDocument();
});

it('does not reuse seats from another showtime', () => {
  setup({ cached: showtime, selectedId: 'other' }).mount();
  expect(screen.getByRole('alert')).toHaveTextContent('chọn ghế');
  expect(screen.queryByText('D4')).not.toBeInTheDocument();
});

it('reuses fresh seat map data and stops checkout at showtime without polling', () => {
  vi.useFakeTimers();
  const { request, mount } = setup({
    cached: { ...showtime, startsAt: new Date(Date.now() + 1000).toISOString() },
  });
  mount();
  expect(screen.getByRole('button', { name: /Tiếp tục/ })).toBeEnabled();
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole('alert')).toHaveTextContent('đã bắt đầu');
  expect(request).not.toHaveBeenCalled();
});

it('preserves the guest draft through a failed refetch and blocks payment until retry succeeds', async () => {
  const user = userEvent.setup();
  const { client, request, mount } = setup({ cached: showtime });
  request
    .mockResolvedValueOnce(Response.json({ error: {} }, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ data: showtime }));
  mount();
  await user.click(screen.getByRole('button', { name: /^Tiếp tục/ }));
  const field = (name) => screen.getByRole('textbox', { name });
  await user.type(field(/Họ và tên/), 'Nguyễn An');
  await user.type(field(/Email/), 'an@example.com');
  await user.type(field(/Số điện thoại/), '0901234567');

  await act(async () => {
    await client.refetchQueries({ queryKey: ['showtimes', id] });
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được');
  expect(screen.queryByRole('button', { name: /^Thanh toán/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByRole('textbox', { name: /Họ và tên/ })).toHaveValue('Nguyễn An');
  expect(field(/Email/)).toHaveValue('an@example.com');
  expect(field(/Số điện thoại/)).toHaveValue('0901234567');
  expect(screen.getByRole('button', { name: /^Thanh toán 117/ })).toBeDisabled();
});

it('uses the lowercase UUID for the request, cache and checkout of an uppercase link', async () => {
  const { client, request, mount } = setup({ routeId: id.toUpperCase() });
  request.mockResolvedValueOnce(Response.json({ data: showtime }));
  mount();
  expect(await screen.findByText(showtime.movieTitle)).toBeVisible();
  expect(request).toHaveBeenCalledWith(
    expect.stringMatching('/showtimes/' + id + '$'),
    expect.anything(),
  );
  expect(client.getQueryData(['showtimes', id])).toEqual({ data: showtime });
});

it('loads active combos by page, keeps selections and reuses cached pages', async () => {
  const user = userEvent.setup();
  const { combos, mount } = setup({ cached: showtime });
  combos
    .mockResolvedValueOnce(comboPage([combo(1, '65000'), combo(2), combo(3), combo(4)], 1, 5))
    .mockResolvedValueOnce(comboPage([combo(5, 20000)], 2, 5));
  mount();
  expect(screen.getByText('Đang tải bắp nước…')).toBeVisible();
  const click = async (name) => user.click(await screen.findByRole('button', { name }));
  await click('Tăng số lượng Combo 1');
  expect(screen.getByText('182.500 ₫')).toBeVisible();
  await click('Trang bắp nước sau');
  await click('Tăng số lượng Combo 5');
  expect(screen.getByText('202.500 ₫')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Trang bắp nước sau' })).toBeDisabled();
  await click('Trang bắp nước trước');
  expect(await screen.findByLabelText('Số lượng Combo 1')).toHaveTextContent('1');
  expect(combos).toHaveBeenCalledTimes(2);
  for (const [index, [url]] of combos.mock.calls.entries()) {
    const params = new URL(url, 'http://localhost').searchParams;
    expect(Object.fromEntries(params)).toEqual({
      page: String(index + 1),
      pageSize: '4',
      isActive: 'true',
    });
  }
});

it('shows the empty state only after a successful response and allows skipping snacks', async () => {
  const user = userEvent.setup();
  setup({ cached: showtime }).mount();
  expect(await screen.findByText(/Hiện chưa có bắp nước/)).toBeVisible();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Tiếp tục không chọn/ }));
  expect(screen.getByRole('textbox', { name: /Họ và tên/ })).toBeVisible();
});

it('retries the failed combo page without losing previously chosen snacks', async () => {
  const user = userEvent.setup();
  const { combos, mount } = setup({ cached: showtime });
  combos
    .mockResolvedValueOnce(comboPage([combo(1), combo(2), combo(3), combo(4)], 1, 5))
    .mockResolvedValueOnce(Response.json({ error: {} }, { status: 500 }))
    .mockResolvedValueOnce(comboPage([combo(5)], 2, 5));
  mount();
  await user.click(await screen.findByRole('button', { name: 'Tăng số lượng Combo 1' }));
  await user.click(screen.getByRole('button', { name: 'Trang bắp nước sau' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được danh sách bắp nước');
  expect(screen.queryByText(/Hiện chưa có bắp nước/)).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('Combo 5')).toBeVisible();
  expect(screen.getByText('182.500 ₫')).toBeVisible();
  expect(combos.mock.calls[2][0]).toBe(combos.mock.calls[1][0]);
});

it('rejects missing, blank and negative prices but accepts an explicit zero', async () => {
  const user = userEvent.setup();
  const { combos, mount } = setup({ cached: showtime });
  combos.mockResolvedValueOnce(
    comboPage([combo(1, null), combo(2, ' '), combo(3, -1), combo(4, 0)]),
  );
  mount();
  expect(await screen.findAllByText('Chưa có giá')).toHaveLength(3);
  for (const n of [1, 2, 3]) {
    expect(screen.getByRole('button', { name: 'Tăng số lượng Combo ' + n })).toBeDisabled();
  }
  await user.click(screen.getByRole('button', { name: 'Tăng số lượng Combo 4' }));
  expect(screen.getByText('1 × Combo 4')).toBeVisible();
  expect(screen.getByText('117.500 ₫', { selector: 'dd[aria-live]' })).toBeVisible();
});

it('decreases a missing combo one at a time only in the snacks summary', async () => {
  const user = userEvent.setup();
  const { client, combos, mount } = setup({ cached: showtime });
  combos
    .mockResolvedValueOnce(comboPage([combo(1), combo(2, 20000)]))
    .mockResolvedValueOnce(comboPage([combo(2, 20000)]));
  mount();
  const add = await screen.findByRole('button', { name: 'Tăng số lượng Combo 1' });
  for (let n = 0; n < 4; n++) await user.click(add);
  await user.click(screen.getByRole('button', { name: 'Tăng số lượng Combo 2' }));

  await act(async () => {
    await client.refetchQueries({ queryKey: ['catalog', 'combos'] });
  });
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Tăng số lượng Combo 1' })).not.toBeInTheDocument(),
  );
  const summary = within(screen.getByRole('complementary', { name: 'Tóm tắt đơn vé' }));
  expect(summary.getByText('4 × Combo 1')).toBeVisible();
  expect(summary.getByText('397.500 ₫')).toBeVisible();
  const minus = summary.getByRole('button', { name: 'Giảm một phần Combo 1' });
  await user.click(minus);
  expect(summary.getByText('3 × Combo 1')).toBeVisible();
  expect(summary.getByText('332.500 ₫')).toBeVisible();
  for (let n = 0; n < 3; n++) await user.click(minus);
  expect(minus).not.toBeInTheDocument();
  expect(summary.queryByText('1 × Combo 1')).not.toBeInTheDocument();
  expect(summary.getByText('1 × Combo 2')).toBeVisible();
  expect(summary.getByText('137.500 ₫')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
  expect(summary.queryByRole('button', { name: /Giảm một phần/ })).not.toBeInTheDocument();
});

it('keeps a refetched price pending across quantity edits and pages until accepted', async () => {
  const user = userEvent.setup();
  const { combos, client, mount } = setup({ cached: showtime });
  combos
    .mockResolvedValueOnce(comboPage([combo(1)], 1, 5))
    .mockResolvedValueOnce(comboPage([combo(1, '80000')], 1, 5))
    .mockResolvedValueOnce(comboPage([combo(5)], 2, 5));
  mount();
  const click = async (name) => user.click(await screen.findByRole('button', { name }));
  await click('Tăng số lượng Combo 1');
  await act(async () => {
    await client.refetchQueries({ queryKey: ['catalog', 'combos'] });
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('65.000 ₫ thành 80.000 ₫');
  await click('Tăng số lượng Combo 1');
  expect(screen.getByText('247.500 ₫')).toBeVisible();
  expect(screen.getByText('277.500 ₫')).toBeVisible();
  await click('Giảm số lượng Combo 1');
  await click('Tăng số lượng Combo 1');
  await click('Trang bắp nước sau');
  await screen.findByText('Combo 5');
  await click('Giảm một phần Combo 1');
  expect(screen.getByText('182.500 ₫')).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('197.500 ₫');
  await click('Tiếp tục với giá mới');
  await click('Quay lại chọn bắp nước');
  expect(screen.getByText('197.500 ₫', { selector: 'dd' })).toBeVisible();
  expect(screen.getByText('Combo 5')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it.each([
  ['missing pricing', { pricing: null }, 'Chưa có giá vé'],
  ['negative base price', { pricing: { ...showtime.pricing, basePrice: -1 } }, 'Chưa có giá vé'],
  ['invalid start time', { startsAt: 'invalid' }, 'Không tải được'],
  ['equivalent ISO timestamp', { startsAt: '2099-12-20T13:00:00.000Z' }, null],
])('preserves the quote and guest draft across %s', async (_, change, message) => {
  const user = userEvent.setup();
  const { client, request, mount } = setup({ cached: showtime });
  const updated = { ...showtime, pricing: { ...showtime.pricing, basePrice: 85000 } };
  if (message) request.mockResolvedValueOnce(Response.json({ data: { ...showtime, ...change } }));
  request.mockResolvedValueOnce(
    Response.json({ data: message ? updated : { ...updated, ...change } }),
  );
  mount();
  expect(screen.getByText('117.500 ₫', { selector: 'dd[aria-live]' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /^Tiếp tục/ }));
  const name = () => screen.getByRole('textbox', { name: /Họ và tên/ });
  await user.type(name(), 'Nguyễn An');
  await act(async () => {
    await client.refetchQueries({ queryKey: ['showtimes', id] });
  });
  if (message) {
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('button', { name: /^Thanh toán/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
  }
  await waitFor(() =>
    expect(document.querySelector('dd[aria-live]')).toHaveTextContent('132.500 ₫'),
  );
  expect(name()).toHaveValue('Nguyễn An');
  expect(screen.getByRole('alert')).toHaveTextContent('117.500 ₫ thành 132.500 ₫');
  await user.type(screen.getByRole('textbox', { name: /Email/ }), 'an@example.com');
  await user.type(screen.getByRole('textbox', { name: /Số điện thoại/ }), '0901234567');
  expect(name()).toHaveValue('Nguyễn An');
  expect(screen.getByRole('button', { name: /^Thanh toán 132/ })).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('117.500 ₫ thành 132.500 ₫');
});

it('keeps an inactive selection excluded across pages until explicitly removed', async () => {
  const user = userEvent.setup();
  const { client, combos, mount } = setup({ cached: showtime });
  combos
    .mockResolvedValueOnce(comboPage([combo(1)], 1, 5))
    .mockResolvedValueOnce(comboPage([{ ...combo(1), isActive: false }], 1, 5))
    .mockResolvedValueOnce(comboPage([combo(5)], 2, 5));
  mount();
  const click = async (name) => user.click(await screen.findByRole('button', { name }));
  await click('Tăng số lượng Combo 1');
  await act(async () => {
    await client.refetchQueries({ queryKey: ['catalog', 'combos'] });
  });
  await screen.findByRole('button', { name: 'Bỏ khỏi đơn: Combo 1' });
  await click('Trang bắp nước sau');
  await screen.findByText('Combo 5');
  expect(screen.getByRole('button', { name: /^Tiếp tục/ })).toBeDisabled();
  expect(screen.getByText('117.500 ₫', { selector: 'dd[aria-live]' })).toBeVisible();
  await click('Bỏ khỏi đơn: Combo 1');
  expect(screen.getByRole('button', { name: /^Tiếp tục/ })).toBeEnabled();
  expect(screen.getByText('Combo 5')).toBeVisible();
});

it('keeps the price from a newer page when an older cached page still lists the same combo', async () => {
  const user = userEvent.setup();
  const { combos, mount, client } = setup({ cached: showtime });
  combos
    .mockResolvedValueOnce(comboPage([combo(1), combo(2), combo(3), combo(4)], 1, 5))
    .mockResolvedValueOnce(comboPage([combo(4, 80000), combo(5)], 2, 6))
    .mockResolvedValueOnce(comboPage([combo(1), combo(2), combo(3)], 1, 6));
  mount();
  const click = async (name) => user.click(await screen.findByRole('button', { name }));
  await click('Tăng số lượng Combo 4');
  await click('Trang bắp nước sau');
  expect(await screen.findByRole('alert')).toHaveTextContent('197.500 ₫');
  await click('Trang bắp nước trước');
  await screen.findByText('Combo 1');
  expect(screen.getByRole('alert')).toHaveTextContent('197.500 ₫');
  expect(screen.getByText('80.000 ₫', { selector: 'strong' })).toBeVisible();
  await act(async () => {
    await client.refetchQueries({ queryKey: ['catalog', 'combos'], type: 'active' });
  });
  await waitFor(() => expect(screen.queryByText('Combo 4')).not.toBeInTheDocument());
  await click('Tiếp tục với giá mới');
  expect(screen.getByRole('button', { name: /^Thanh toán 197/ })).toBeVisible();
});

it('shows hold expiry instead of a pricing retry during a failed refetch', async () => {
  const { mount, client } = setup({ cached: showtime });
  mount();
  act(() => {
    client.setQueryData(['showtimes', id], { data: { ...showtime, pricing: null } });
  });
  expect(await screen.findByText(/Chưa có giá vé/)).toBeVisible();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 601000);
  try {
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByText('Đã hết thời gian giữ ghế')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Chọn lại ghế' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();
  } finally {
    vi.restoreAllMocks();
  }
});

it('prioritizes a started showtime over reselecting seats when both deadlines pass in the background', () => {
  vi.useFakeTimers();
  setup({ cached: { ...showtime, startsAt: new Date(Date.now() + 1000).toISOString() } }).mount();
  vi.setSystemTime(Date.now() + 601000);
  fireEvent(window, new Event('pageshow'));
  expect(screen.getByRole('alert')).toHaveTextContent('đã bắt đầu');
  expect(screen.queryByRole('link', { name: 'Chọn lại ghế' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Chọn suất khác' })).toBeVisible();
});

it.each(['starts', 'closed', '404', 'missing', '500'])(
  'honors late booking success despite a showtime change %s',
  async (mode) => {
    const user = userEvent.setup();
    let finish;
    const onConfirm = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { mount, client, request } = setup({ cached: showtime, onConfirm });
    mount();
    await user.click(screen.getByRole('button', { name: /^Tiếp tục/ }));
    for (const [name, value] of [
      [/Họ và tên/, 'Nguyễn An'],
      [/Email/, 'an@example.com'],
      [/Số điện thoại/, '0901234567'],
    ]) {
      fireEvent.change(screen.getByLabelText(name), { target: { value } });
    }
    await user.click(screen.getByRole('button', { name: /^Thanh toán/ }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    const patch = {
      starts: { startsAt: '2020-01-01T00:00:00Z' },
      closed: { status: 'started' },
      missing: { pricing: null },
    }[mode];
    request.mockResolvedValueOnce(
      patch
        ? Response.json({ data: { ...showtime, ...patch } })
        : Response.json({ error: {} }, { status: Number(mode) }),
    );
    await act(async () => {
      await client.refetchQueries({ queryKey: ['showtimes', id] });
      await new Promise((resolve) => notifyManager.schedule(resolve));
    });
    await act(async () => finish({ data: { bookingId: 'order', paymentUrl: null } }));
    expect(screen.getByText('Đã tạo đơn vé. Đang chờ thanh toán.')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Chọn suất khác' })).not.toBeInTheDocument();
  },
);

it.each(['missing', '500'])(
  'tracks expiration before the first valid showtime quote %s',
  async (mode) => {
    const { mount, request, combos } = setup();
    request.mockResolvedValueOnce(
      mode === 'missing'
        ? Response.json({ data: { ...showtime, pricing: null } })
        : Response.json({ error: {} }, { status: 500 }),
    );
    mount();
    expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeVisible();
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 601000);
    try {
      fireEvent(window, new Event('pageshow'));
      expect(screen.getByRole('alert')).toHaveTextContent('Đã hết thời gian giữ ghế');
      expect(screen.getByRole('link', { name: 'Chọn lại ghế' })).toBeVisible();
      expect(combos).not.toHaveBeenCalled();
    } finally {
      now.mockRestore();
    }
  },
);
