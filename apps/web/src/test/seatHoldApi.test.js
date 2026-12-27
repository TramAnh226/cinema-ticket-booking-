import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setInMemoryAccessToken, setInMemoryGuestToken } from '../lib/apiClient';
import { activeSeatHoldOptions, clearActiveSeatHold, prepareSeatHold } from '../lib/seatHoldApi';

const guest = { isInitializing: false, user: null, accessToken: null };
const customer = { ...guest, user: { id: 'customer-1', role: 'customer' }, accessToken: 'jwt-1' };
const selection = {
  showtimeId: 'b1254d8e-4433-45f8-aaa8-d52a91ff1001',
  seatIds: ['e085c962-424a-41a8-8ee8-3d984f17c101', 'e085c962-424a-41a8-8ee8-3d984f17c102'],
};
const hold = {
  ...selection,
  seatIds: [...selection.seatIds].reverse(),
  holdId: '40d623da-a9bc-4780-ac52-292a1e76c003',
  expiresAt: '2099-12-17T12:10:00Z',
};
const reply = (data, status = 200) => Response.json({ data }, { status });
const fail = (status, code, headers) => Response.json({ error: { code } }, { status, headers });
const http = vi.fn();
let client;
beforeEach(() => {
  client = new QueryClient();
  vi.stubGlobal('fetch', http.mockReset());
});
afterEach(() => {
  client.clear();
  setInMemoryAccessToken(null);
  setInMemoryGuestToken(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('seat hold requests', () => {
  it('does not submit as a Customer when login races Guest session creation', async () => {
    http.mockResolvedValueOnce(reply({ guestToken: 'guest-one' }, 201));
    const submit = prepareSeatHold(selection);
    const pending = submit(guest);
    setInMemoryAccessToken(customer.accessToken);
    await Promise.all([
      expect(submit(customer)).rejects.toMatchObject({ code: 'HOLD_SESSION_CHANGED' }),
      expect(pending).rejects.toMatchObject({ code: 'HOLD_SESSION_CHANGED' }),
    ]);
    expect(http).toHaveBeenCalledTimes(1);
  });

  it.each([
    { expiresAt: '2000-01-01T00:00:00Z' },
    { showtimeId: hold.holdId },
    { seatIds: [selection.seatIds[0]] },
  ])('rejects expired or mismatched holds (%#)', async (change) => {
    setInMemoryGuestToken('guest-one');
    http.mockResolvedValueOnce(reply({ ...hold, ...change }, 201));
    await expect(prepareSeatHold(selection)(guest)).rejects.toMatchObject({
      code: 'HOLD_NOT_CURRENT',
    });
  });

  it('creates a Guest session only on submission and coalesces double clicks', async () => {
    http
      .mockResolvedValueOnce(reply({ guestToken: 'guest-one' }, 201))
      .mockResolvedValueOnce(reply(hold, 201));
    const submit = prepareSeatHold(selection);
    expect(activeSeatHoldOptions(guest).enabled).toBe(false);
    expect(http).not.toHaveBeenCalled();
    const pending = submit(guest);
    expect(submit(guest)).toBe(pending);
    await expect(pending).resolves.toEqual(hold);
    expect(http).toHaveBeenCalledTimes(2);
    expect(http.mock.calls[0][0]).toMatch(/\/guest-sessions$/);
    const [url, init] = http.mock.calls[1];
    expect(url).toMatch(/\/seat-holds$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(selection);
    expect(init.headers.get('X-Guest-Token')).toBe('guest-one');
    expect(init.headers.has('Authorization')).toBe(false);
    expect(init.headers.get('Idempotency-Key')).toMatch(/^[a-f0-9-]{36}$/);
    await expect(submit(guest)).rejects.toMatchObject({ code: 'HOLD_REQUEST_CLOSED' });
  });
  it('blocks invalid bodies, initializing auth and non-customer roles before any HTTP call', async () => {
    expect(() =>
      prepareSeatHold({ ...selection, seatIds: Array(2).fill(selection.seatIds[0]) }),
    ).toThrow();
    expect(() => prepareSeatHold({ ...selection, price: 1 })).toThrow();
    await expect(
      prepareSeatHold(selection)({ ...guest, isInitializing: true }),
    ).rejects.toMatchObject({ code: 'HOLD_SESSION_CHANGED' });
    setInMemoryAccessToken(customer.accessToken);
    await expect(
      prepareSeatHold(selection)({ ...customer, user: { ...customer.user, role: 'admin' } }),
    ).rejects.toThrow();
    expect(http).not.toHaveBeenCalled();
  });
  it('preserves the Customer key and body on JWT refresh and does not send Guest credentials', async () => {
    setInMemoryAccessToken(customer.accessToken);
    setInMemoryGuestToken('guest-one');
    http
      .mockResolvedValueOnce(fail(401, 'INVALID_TOKEN'))
      .mockResolvedValueOnce(Response.json({ ...customer, accessToken: 'jwt-2' }))
      .mockResolvedValueOnce(reply(hold, 201));
    await expect(prepareSeatHold(selection)(customer)).resolves.toEqual(hold);
    const [first, refresh, last] = http.mock.calls;
    expect(refresh[0]).toMatch(/\/auth\/refresh$/);
    expect(last[1].headers.get('Authorization')).toBe('Bearer jwt-2');
    expect(last[1].headers.has('X-Guest-Token')).toBe(false);
    expect(last[1].headers.get('Idempotency-Key')).toBe(first[1].headers.get('Idempotency-Key'));
    expect(last[1].body).toBe(first[1].body);
  });
  it('never retries as another Customer after refresh', async () => {
    setInMemoryAccessToken(customer.accessToken);
    http
      .mockResolvedValueOnce(fail(401, 'INVALID_TOKEN'))
      .mockResolvedValueOnce(
        Response.json({ user: { id: 'customer-2', role: 'customer' }, accessToken: 'jwt-2' }),
      );
    await expect(prepareSeatHold(selection)(customer)).rejects.toMatchObject({
      code: 'HOLD_SESSION_CHANGED',
    });
    expect(http).toHaveBeenCalledTimes(2);
  });
  it('aborts a stalled POST and keeps its key for an explicit retry', async () => {
    setInMemoryGuestToken('guest-one');
    const submit = prepareSeatHold(selection);
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const controller = new AbortController();
    timeout.mockReturnValueOnce(controller.signal);
    try {
      http
        .mockImplementationOnce(
          (_, { signal }) =>
            new Promise((_, reject) => {
              signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            }),
        )
        .mockResolvedValueOnce(reply(hold, 201))
        .mockResolvedValueOnce(reply(hold));
      const pending = submit(guest);
      controller.abort(new DOMException('Timed out', 'TimeoutError'));
      await expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
      expect(http).toHaveBeenCalledTimes(1);
      await expect(submit(guest)).resolves.toEqual(hold);
      const [first, second, active] = http.mock.calls;
      expect(second[1].headers.get('Idempotency-Key')).toBe(
        first[1].headers.get('Idempotency-Key'),
      );
      expect(second[1].body).toBe(first[1].body);
      expect(active[0]).toMatch(/\/seat-holds\/active$/);
    } finally {
      timeout.mockRestore();
    }
  });
  it('uses the original request on network retry and verifies the active hold', async () => {
    setInMemoryGuestToken('guest-one');
    const input = structuredClone(selection);
    const submit = prepareSeatHold(input);
    http
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(reply(hold, 201))
      .mockResolvedValueOnce(reply(hold));
    await expect(submit(guest)).rejects.toMatchObject({
      message: 'Không thể kết nối đến máy chủ. Vui lòng thử lại.',
      cause: expect.objectContaining({ message: 'offline' }),
    });
    input.seatIds.pop();
    await expect(submit(guest)).resolves.toEqual(hold);
    const [first, second, active] = http.mock.calls;
    expect(second[1].body).toBe(first[1].body);
    expect(second[1].headers.get('Idempotency-Key')).toBe(first[1].headers.get('Idempotency-Key'));
    expect(active[0]).toMatch(/\/seat-holds\/active$/);
    expect(active[1].headers.has('Idempotency-Key')).toBe(false);
    expect(active[1].body).toBeUndefined();
  });
  it.each([null, { ...hold, holdId: selection.showtimeId }])(
    'rejects a replay if the active hold no longer matches (%#)',
    async (active) => {
      setInMemoryGuestToken('guest-one');
      http
        .mockResolvedValueOnce(fail(409, 'REQUEST_IN_PROGRESS'))
        .mockResolvedValueOnce(reply(hold, 201))
        .mockResolvedValueOnce(reply(active));
      const submit = prepareSeatHold(selection);
      await expect(submit(guest)).rejects.toMatchObject({ code: 'REQUEST_IN_PROGRESS' });
      await expect(submit(guest)).rejects.toMatchObject({ code: 'HOLD_NOT_CURRENT' });
    },
  );
  it('requires a new action and key after a business conflict', async () => {
    setInMemoryGuestToken('guest-one');
    http.mockResolvedValueOnce(fail(409, 'SEAT_TAKEN')).mockResolvedValueOnce(reply(hold, 201));
    const submit = prepareSeatHold(selection);
    await expect(submit(guest)).rejects.toMatchObject({ code: 'SEAT_TAKEN' });
    await expect(submit(guest)).rejects.toMatchObject({ code: 'HOLD_REQUEST_CLOSED' });
    await prepareSeatHold(selection)(guest);
    expect(http.mock.calls[1][1].headers.get('Idempotency-Key')).not.toBe(
      http.mock.calls[0][1].headers.get('Idempotency-Key'),
    );
  });
  it('respects Retry-After without an automatic POST loop', async () => {
    vi.useFakeTimers();
    setInMemoryGuestToken('guest-one');
    http
      .mockResolvedValueOnce(fail(429, 'RATE_LIMITED', { 'Retry-After': '12' }))
      .mockResolvedValueOnce(reply(hold, 201))
      .mockResolvedValueOnce(reply(hold));
    const submit = prepareSeatHold(selection);
    await expect(submit(guest)).rejects.toMatchObject({ retryAfter: 12 });
    vi.advanceTimersByTime(11000);
    await expect(submit(guest)).rejects.toMatchObject({ retryAfter: 1 });
    expect(http).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    await expect(submit(guest)).resolves.toEqual(hold);
  });
  it('keeps an expired Guest session error separate from JWT refresh and rejects a changed Guest', async () => {
    setInMemoryGuestToken('guest-one');
    http.mockResolvedValueOnce(fail(401, 'GUEST_TOKEN_EXPIRED'));
    const submit = prepareSeatHold(selection);
    await expect(submit(guest)).rejects.toMatchObject({ code: 'GUEST_TOKEN_EXPIRED' });
    setInMemoryGuestToken('guest-two');
    await expect(submit(guest)).rejects.toMatchObject({ code: 'HOLD_SESSION_CHANGED' });
    expect(http).toHaveBeenCalledTimes(1);
  });
});

describe('Guest hold handoff', () => {
  function start() {
    const trackGuestHold = vi.fn();
    const ui = prepareSeatHold(selection)(guest, {
      beforePost: async () => {},
      selectedSeats: selection.seatIds.map((id) => ({ id })),
      trackGuestHold,
    });
    const [job] = trackGuestHold.mock.calls[0];
    return { ui, job };
  }

  it('times out a stalled Guest session before POST and allows a new session', async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(controller.signal);
    http.mockImplementationOnce(
      (_, { signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    const { ui } = start();
    await vi.waitFor(() => expect(http).toHaveBeenCalledOnce());
    expect(timeout).toHaveBeenCalledWith(12000);
    controller.abort(new DOMException('Timeout', 'TimeoutError'));
    await expect(ui).rejects.toMatchObject({ code: 'HOLD_NOT_SENT' });
    expect(http).toHaveBeenCalledOnce();
    http
      .mockResolvedValueOnce(reply({ guestToken: 'guest-two' }, 201))
      .mockResolvedValueOnce(reply(hold, 201));
    await expect(start().ui).resolves.toEqual(hold);
  });

  it.each([
    ['Phiên không hợp lệ.', 'Phiên không hợp lệ.'],
    [undefined, 'Chưa thể xác minh lượt giữ của khách.'],
  ])('preserves Guest recovery error details with server message %s', async (message, expected) => {
    setInMemoryGuestToken('guest-one');
    http
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        Response.json(
          { error: { code: 'RATE_LIMITED', message } },
          { status: 429, headers: { 'Retry-After': '12' } },
        ),
      );
    const { ui, job } = start();
    await expect(ui).rejects.toThrow('offline');
    await expect(job.recover()).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
      retryAfter: 12,
      message: expected,
    });
  });

  it('stops before sending if login wins the race with Guest session creation', async () => {
    http.mockImplementationOnce(async () => {
      setInMemoryAccessToken(customer.accessToken);
      return reply({ guestToken: 'guest-one' }, 201);
    });
    const { ui, job } = start();
    await expect(ui).rejects.toMatchObject({ code: 'HOLD_NOT_SENT' });
    await expect(job.recover({ retry: true })).rejects.toMatchObject({ code: 'HOLD_NOT_SENT' });
    expect(http).toHaveBeenCalledTimes(1);
    expect(http.mock.calls[0][0]).toMatch(/guest-sessions$/);
  });

  it('preserves Retry-After when Guest session creation is rate limited', async () => {
    vi.useFakeTimers();
    http.mockResolvedValueOnce(fail(429, 'RATE_LIMITED', { 'Retry-After': '12' }));
    const submit = prepareSeatHold(selection);
    const handoff = {
      beforePost: async () => {},
      selectedSeats: selection.seatIds.map((id) => ({ id })),
      trackGuestHold: vi.fn(),
    };
    await expect(submit(guest, handoff)).rejects.toMatchObject({ status: 429, retryAfter: 12 });
    vi.advanceTimersByTime(11000);
    await expect(submit(guest, handoff)).rejects.toMatchObject({ status: 429, retryAfter: 1 });
    expect(http).toHaveBeenCalledTimes(1);
    expect(http.mock.calls[0][0]).toMatch(/guest-sessions$/);
  });

  it('gives only the provider a validated 201 after login', async () => {
    setInMemoryGuestToken('guest-one');
    http.mockImplementationOnce(async () => {
      setInMemoryAccessToken(customer.accessToken);
      return reply(hold, 201);
    });
    const { ui, job } = start();
    await expect(ui).rejects.toMatchObject({ code: 'HOLD_SESSION_CHANGED' });
    await expect(job.promise).resolves.toEqual(hold);
    expect(http).toHaveBeenCalledTimes(1);
  });

  it('recovers a lost 201 with the original Guest alone, without POST or refresh', async () => {
    setInMemoryGuestToken('guest-one');
    http.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(reply(hold));
    const { ui, job } = start();
    await expect(ui).rejects.toMatchObject({
      message: 'Không thể kết nối đến máy chủ. Vui lòng thử lại.',
      cause: expect.objectContaining({ message: 'offline' }),
    });
    setInMemoryAccessToken(customer.accessToken);
    await expect(job.recover()).resolves.toEqual(hold);
    const [url, init] = http.mock.calls[1];
    expect(url).toMatch(/seat-holds\/active$/);
    expect(init.headers.get('X-Guest-Token')).toBe('guest-one');
    expect(init.headers.has('Authorization')).toBe(false);
    expect(init.credentials).toBe('omit');
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('only replays an uncertain POST on explicit retry and verifies the replay', async () => {
    setInMemoryGuestToken('guest-one');
    http
      .mockResolvedValueOnce(fail(408, 'TIMEOUT'))
      .mockResolvedValueOnce(reply(null))
      .mockResolvedValueOnce(reply(null))
      .mockResolvedValueOnce(reply(hold, 201))
      .mockResolvedValueOnce(reply(hold));
    const { ui, job } = start();
    await expect(ui).rejects.toMatchObject({ status: 408 });
    setInMemoryAccessToken(customer.accessToken);
    await expect(job.recover()).resolves.toBeNull();
    expect(http).toHaveBeenCalledTimes(2);
    await expect(
      Promise.all([job.recover({ retry: true }), job.recover({ retry: true })]),
    ).resolves.toEqual([hold, hold]);
    expect(http).toHaveBeenCalledTimes(5);
    const [[, first], , , [, retry], [url]] = http.mock.calls;
    expect(retry.method).toBe('POST');
    expect(retry.headers.get('X-Guest-Token')).toBe('guest-one');
    expect(retry.headers.has('Authorization')).toBe(false);
    expect(retry.headers.get('Idempotency-Key')).toBe(first.headers.get('Idempotency-Key'));
    expect(retry.body).toBe(first.body);
    expect(url).toMatch(/seat-holds\/active$/);
  });

  it('rejects a late Guest read after the token changes', async () => {
    setInMemoryGuestToken('guest-one');
    http.mockRejectedValueOnce(new TypeError('offline')).mockImplementationOnce(async () => {
      setInMemoryGuestToken('guest-two');
      return reply(hold);
    });
    const { ui, job } = start();
    await expect(ui).rejects.toMatchObject({
      message: 'Không thể kết nối đến máy chủ. Vui lòng thử lại.',
      cause: expect.objectContaining({ message: 'offline' }),
    });
    setInMemoryAccessToken(customer.accessToken);
    await expect(job.recover({ retry: true })).rejects.toMatchObject({
      code: 'HOLD_SESSION_CHANGED',
    });
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('never hands another selection to Checkout after a lost response', async () => {
    setInMemoryGuestToken('guest-one');
    http
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(reply({ ...hold, seatIds: [selection.seatIds[0]] }));
    const { ui, job } = start();
    await expect(ui).rejects.toMatchObject({
      message: 'Không thể kết nối đến máy chủ. Vui lòng thử lại.',
      cause: expect.objectContaining({ message: 'offline' }),
    });
    setInMemoryAccessToken(customer.accessToken);
    await expect(job.recover({ retry: true })).rejects.toMatchObject({ code: 'HOLD_NOT_CURRENT' });
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('does not replay a definitive Guest conflict even when retry is requested', async () => {
    setInMemoryGuestToken('guest-one');
    http.mockResolvedValueOnce(fail(409, 'SEAT_TAKEN')).mockResolvedValueOnce(reply(null));
    const { ui, job } = start();
    await expect(ui).rejects.toMatchObject({ code: 'SEAT_TAKEN' });
    setInMemoryAccessToken(customer.accessToken);
    await expect(job.recover({ retry: true })).resolves.toBeNull();
    expect(http.mock.calls.map(([, init]) => init.method)).toEqual(['POST', 'GET']);
  });
});

describe('active hold query', () => {
  it('deduplicates concurrent reads, accepts null and separates owners without leaking tokens', async () => {
    setInMemoryGuestToken('guest-one');
    const opts = activeSeatHoldOptions(guest);
    expect(activeSeatHoldOptions({ ...guest, isInitializing: true }).enabled).toBe(false);
    expect(JSON.stringify(opts.queryKey)).not.toContain('guest-one');
    http.mockResolvedValueOnce(reply(null));
    await expect(Promise.all([client.fetchQuery(opts), client.fetchQuery(opts)])).resolves.toEqual([
      null,
      null,
    ]);
    expect(http).toHaveBeenCalledTimes(1);
    setInMemoryGuestToken('guest-two');
    expect(activeSeatHoldOptions(guest).queryKey).not.toEqual(opts.queryKey);
    await expect(client.fetchQuery(opts)).rejects.toMatchObject({ code: 'HOLD_SESSION_CHANGED' });
    setInMemoryAccessToken(customer.accessToken);
    expect(activeSeatHoldOptions(customer).queryKey).toEqual([
      'seat-holds',
      'active',
      'customer:customer-1',
    ]);
  });
  it('aborts the previous query and clears personal data on session change', async () => {
    setInMemoryGuestToken('guest-one');
    http.mockImplementationOnce(() => new Promise(() => {}));
    const opts = activeSeatHoldOptions(guest);
    const pending = client.fetchQuery(opts);
    clearActiveSeatHold(client);
    await expect(pending).rejects.toThrow();
    expect(http.mock.calls[0][1].signal.aborted).toBe(true);
    expect(client.getQueryState(opts.queryKey)).toBeUndefined();
  });
});
