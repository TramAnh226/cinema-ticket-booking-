import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiFetch,
  clearInMemoryGuestToken,
  createGuestSession,
  getInMemoryGuestToken,
  setInMemoryAccessToken,
  setInMemoryGuestToken,
} from '../lib/apiClient';

describe('apiClient guest token & Idempotency-Key retry behavior', () => {
  it.each([
    [new TypeError('Failed to fetch'), 'Không thể kết nối đến máy chủ. Vui lòng thử lại.'],
    [new DOMException('Timed out', 'TimeoutError'), 'Yêu cầu quá thời gian chờ. Vui lòng thử lại.'],
  ])('localizes transport failures without changing their kind', async (error, message) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error));
    await expect(apiFetch('/movies')).rejects.toMatchObject({ name: error.name, message });
  });

  it('keeps intentional cancellations intact', async () => {
    const abort = new DOMException('Cancelled', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort));
    await expect(apiFetch('/movies')).rejects.toBe(abort);
  });

  it('preserves HTTP metadata while localizing server failures', async () => {
    const error = { code: 'UNAVAILABLE', message: 'Service unavailable', requestId: 'req-1' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error }, { status: 503 })));
    await expect(apiFetch('/movies')).rejects.toMatchObject({
      status: 503, code: error.code, requestId: error.requestId,
      message: 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.',
    });
  });

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setInMemoryAccessToken(null);
    clearInMemoryGuestToken();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('stores Guest token only in RAM, attaches X-Guest-Token, and skips JWT refresh on GUEST_TOKEN_* 401', async () => {
    const fetchMock = vi.fn(async (url, init) => {
      if (url.endsWith('/guest-sessions')) {
        return new Response(
          JSON.stringify({
            data: { guestToken: 'guest_ram_123', expiresAt: '2026-12-17T12:30:00Z' },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/seat-holds')) {
        expect(new Headers(init.headers).get('X-Guest-Token')).toBe('guest_ram_123');
        return new Response(
          JSON.stringify({
            error: { code: 'GUEST_TOKEN_EXPIRED', message: 'Phiên khách hết hạn' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/auth/refresh')) {
        throw new Error('Should NOT refresh JWT on GUEST_TOKEN_* errors');
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const session = await createGuestSession();
    expect(session.guestToken).toBe('guest_ram_123');
    expect(getInMemoryGuestToken()).toBe('guest_ram_123');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    await expect(
      apiFetch('/seat-holds', { method: 'POST', body: JSON.stringify({ seatIds: ['s1'] }) }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'GUEST_TOKEN_EXPIRED',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('preserves Idempotency-Key when retrying after JWT auto-refresh and attaches X-Guest-Token when includeGuestToken is true', async () => {
    setInMemoryAccessToken('expired-jwt');
    setInMemoryGuestToken('guest_ram_456');

    const sentIdempotencyKeys = [];
    let attempt = 0;

    const fetchMock = vi.fn(async (url, init) => {
      if (url.endsWith('/bookings')) {
        attempt += 1;
        const headers = new Headers(init.headers);
        sentIdempotencyKeys.push(headers.get('Idempotency-Key'));
        if (attempt === 1) {
          return new Response(JSON.stringify({ error: { code: 'INVALID_TOKEN', message: 'Expired' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        expect(headers.get('Authorization')).toBe('Bearer fresh-jwt');
        return new Response(JSON.stringify({ data: { bookingId: 'b-1' } }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith('/auth/refresh')) {
        return new Response(
          JSON.stringify({ accessToken: 'fresh-jwt', user: { id: 'u1', role: 'customer' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.endsWith('/seat-holds/h1/owner')) {
        const headers = new Headers(init.headers);
        expect(headers.get('Authorization')).toBe('Bearer fresh-jwt');
        expect(headers.get('X-Guest-Token')).toBe('guest_ram_456');
        return new Response(JSON.stringify({ data: { holdId: 'h1' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const idemKey = '11111111-1111-4111-8111-111111111111';
    const bookingRes = await apiFetch('/bookings', {
      method: 'POST',
      headers: { 'Idempotency-Key': idemKey },
      body: JSON.stringify({ holdId: 'h1' }),
    });

    expect(bookingRes.data.bookingId).toBe('b-1');
    expect(sentIdempotencyKeys).toEqual([idemKey, idemKey]);

    const transferRes = await apiFetch('/seat-holds/h1/owner', {
      method: 'PUT',
      includeGuestToken: true,
    });
    expect(transferRes.data.holdId).toBe('h1');
  });

  it('extracts retryAfter and requestId on 429 RATE_LIMITED responses', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'RATE_LIMITED',
            message: 'Quá nhiều yêu cầu',
            requestId: 'req-429-xyz',
          },
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '42',
          },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/guest-sessions', { method: 'POST' })).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      retryAfter: 42,
      requestId: 'req-429-xyz',
    });
  });

  it('omits Authorization and X-Guest-Token headers when omitAuth is true', async () => {
    setInMemoryAccessToken('staff-jwt-token');
    setInMemoryGuestToken('guest-ram-token');

    const fetchMock = vi.fn(async (url, init) => {
      const headers = new Headers(init.headers);
      expect(headers.get('Authorization')).toBeNull();
      expect(headers.get('X-Guest-Token')).toBeNull();
      return new Response(JSON.stringify({ data: { bookingCode: 'GUEST1234' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiFetch('/bookings/lookup', {
      method: 'POST',
      body: JSON.stringify({ bookingCode: 'GUEST1234', contact: 'guest@example.com' }),
      omitAuth: true,
    });
    expect(res.data.bookingCode).toBe('GUEST1234');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not attempt /auth/refresh when /auth/change-password returns 401 INVALID_CREDENTIALS', async () => {
    setInMemoryAccessToken('valid-jwt');
    const fetchMock = vi.fn(async (url) => {
      expect(url).toMatch(/\/auth\/change-password$/);
      return new Response(
        JSON.stringify({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Mật khẩu hiện tại không đúng',
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: 'Wrong', newPassword: 'NewPassword1' }),
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
