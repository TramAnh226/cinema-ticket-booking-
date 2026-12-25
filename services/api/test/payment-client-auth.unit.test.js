import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '@cinema/shared';
import {
  PAYMENT_UUID_NAMESPACE,
  createPaymentClient,
  createPaymentIdempotencyKey,
} from '../src/services/payment.client.js';
import { createOptionalCustomerActor } from '../src/middlewares/bookingAuth.js';

const UUID_V5_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const BOOKING_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_BOOKING_ID = '22222222-2222-4222-8222-222222222222';
// Independently computed RFC 4122 UUID v5 for namespace PAYMENT_UUID_NAMESPACE and name `${BOOKING_ID}:1`
const EXPECTED_UUID_V5_BOOKING_1_ATTEMPT_1 = '577f1127-511a-52cf-a561-77be266481cf';

describe('payment.client unit tests', () => {
  it('generates deterministic RFC 4122 UUID v5 keys per bookingId and attemptNumber', () => {
    const key1a = createPaymentIdempotencyKey(BOOKING_ID, 1);
    const key1b = createPaymentIdempotencyKey(BOOKING_ID, 1, PAYMENT_UUID_NAMESPACE);
    const key2 = createPaymentIdempotencyKey(BOOKING_ID, 2);
    const otherBookingKey = createPaymentIdempotencyKey(OTHER_BOOKING_ID, 1);
    const customNsKey = createPaymentIdempotencyKey(
      BOOKING_ID,
      1,
      '00000000-0000-4000-8000-000000000001',
    );

    expect(key1a).toMatch(UUID_V5_REGEX);
    expect(key1a).toBe(EXPECTED_UUID_V5_BOOKING_1_ATTEMPT_1);
    expect(key1a).toBe(key1b);
    expect(key2).toMatch(UUID_V5_REGEX);
    expect(key2).not.toBe(key1a);
    expect(otherBookingKey).toMatch(UUID_V5_REGEX);
    expect(otherBookingKey).not.toBe(key1a);
    expect(customNsKey).not.toBe(key1a);
  });

  it('creates a payment session with normalized headers, returnUrl and ISO expiresAt', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        sessionId: 'sess-001',
        paymentUrl: 'http://localhost:4001/pay/sess-001',
        expiresAt: '2026-12-25T10:10:00.000Z',
      }),
    });

    const client = createPaymentClient({
      baseUrl: 'http://payment.internal:4001/',
      apiKey: 'secret-key',
      clientOrigin: ' , https://cinema.example.com/ , http://localhost:5173',
      fetchImpl,
    });

    const session = await client.createSession({
      bookingId: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      amount: 150000,
      expiresAt: new Date('2026-12-25T10:15:00.000Z'),
      idempotencyKey: 'idem-key-1',
      requestId: 'req-123',
    });

    expect(session).toEqual({
      sessionId: 'sess-001',
      paymentUrl: 'http://localhost:4001/pay/sess-001',
      expiresAt: '2026-12-25T10:10:00.000Z',
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://payment.internal:4001/api/v1/payments/sessions');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'x-api-key': 'secret-key',
      'Idempotency-Key': 'idem-key-1',
      'x-request-id': 'req-123',
    });
    expect(JSON.parse(init.body)).toEqual({
      bookingRef: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      amount: 150000,
      currency: 'VND',
      returnUrl: 'https://cinema.example.com/lookup?bookingCode=K7M4Q9XT2P',
      expiresAt: '2026-12-25T10:15:00.000Z',
    });
  });

  it('supports string expiresAt, empty optional headers and fallback clientOrigin', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        sessionId: 'sess-002',
        paymentUrl: 'http://localhost:4001/pay/sess-002',
        expiresAt: '2026-12-25T12:00:00.000Z',
      }),
    });

    const client = createPaymentClient({
      baseUrl: 'http://localhost:4001',
      apiKey: 'secret-key',
      clientOrigin: '   ',
      fetchImpl,
    });

    const session = await client.createSession({
      bookingId: BOOKING_ID,
      bookingCode: 'ABCD1234',
      amount: 75000,
      expiresAt: '2026-12-25T12:00:00+07:00',
    });

    expect(session?.sessionId).toBe('sess-002');
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'x-api-key': 'secret-key',
    });
    expect(JSON.parse(init.body).returnUrl).toBe(
      'http://localhost:5173/lookup?bookingCode=ABCD1234',
    );
    expect(JSON.parse(init.body).expiresAt).toBe('2026-12-25T05:00:00.000Z');
  });

  it('returns null when Payment Service returns non-ok, malformed JSON, incomplete payload, or throws', async () => {
    const cases = [
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({ error: 'unavailable' }),
      }),
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('invalid json');
        },
      }),
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ sessionId: 'sess-only' }),
      }),
      vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    ];

    for (const fetchImpl of cases) {
      const client = createPaymentClient({
        baseUrl: 'http://localhost:4001',
        apiKey: 'secret-key',
        clientOrigin: 'http://localhost:5173',
        fetchImpl,
      });

      const result = await client.createSession({
        bookingId: BOOKING_ID,
        bookingCode: 'K7M4Q9XT2P',
        amount: 100000,
      });
      expect(result).toBeNull();
    }
  });

  it('passes AbortSignal.timeout(5000) to fetch and returns null when request hangs until timeout', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const controller = new AbortController();
      setTimeout(() => {
        controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
      }, 15);
      return controller.signal;
    });

    try {
      let receivedSignal;
      const hangingFetch = vi.fn((_url, init) => {
        receivedSignal = init?.signal;
        return new Promise((_resolve, reject) => {
          if (!init?.signal) return;
          if (init.signal.aborted) {
            reject(init.signal.reason);
            return;
          }
          init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
        });
      });

      const client = createPaymentClient({
        baseUrl: 'http://localhost:4001',
        apiKey: 'secret-key',
        clientOrigin: 'http://localhost:5173',
        fetchImpl: hangingFetch,
      });

      const result = await client.createSession({
        bookingId: BOOKING_ID,
        bookingCode: 'K7M4Q9XT2P',
        amount: 100000,
      });

      expect(timeoutSpy).toHaveBeenCalledWith(5000);
      expect(receivedSignal).toBeInstanceOf(AbortSignal);
      expect(receivedSignal.aborted).toBe(true);
      expect(result).toBeNull();
    } finally {
      timeoutSpy.mockRestore();
    }
  });
});

describe('createOptionalCustomerActor middleware unit tests', () => {
  it('assigns guest actor when Authorization header is absent', async () => {
    const middleware = createOptionalCustomerActor();
    const req = { headers: {} };
    const next = vi.fn();

    await middleware(req, {}, next);

    expect(req.actor).toEqual({ type: 'guest', role: ROLES.GUEST });
    expect(next).toHaveBeenCalledWith();
  });

  it('returns 401 UNAUTHORIZED for non-Bearer header or empty Bearer token', async () => {
    const middleware = createOptionalCustomerActor();

    for (const authorization of ['Basic abc', 'Bearer   ']) {
      const req = { headers: { authorization } };
      const next = vi.fn();
      await middleware(req, {}, next);

      const err = next.mock.calls[0][0];
      expect(err?.statusCode).toBe(401);
      expect(err?.code).toBe('UNAUTHORIZED');
    }
  });

  it('returns 401 INVALID_TOKEN when verifyJwt rejects', async () => {
    const middleware = createOptionalCustomerActor({
      verifyJwt: vi.fn().mockRejectedValue(new Error('jwt expired')),
    });
    const req = { headers: { authorization: 'Bearer expired.jwt.token' } };
    const next = vi.fn();

    await middleware(req, {}, next);

    const err = next.mock.calls[0][0];
    expect(err?.statusCode).toBe(401);
    expect(err?.code).toBe('INVALID_TOKEN');
  });

  it('forwards authModel resolution errors (e.g. inactive user or revoked token version)', async () => {
    const inactiveMiddleware = createOptionalCustomerActor({
      verifyJwt: vi.fn().mockResolvedValue({
        id: 'user-1',
        role: ROLES.CUSTOMER,
        cinemaIds: [],
        tokenVersion: 1,
      }),
      authModel: {
        findUserById: vi.fn().mockResolvedValue({
          id: 'user-1',
          role: ROLES.CUSTOMER,
          is_active: false,
          token_version: 1,
        }),
        getUserCinemaIds: vi.fn().mockResolvedValue([]),
      },
    });
    const inactiveReq = { headers: { authorization: 'Bearer valid.jwt.token' } };
    const inactiveNext = vi.fn();

    await inactiveMiddleware(inactiveReq, {}, inactiveNext);

    const inactiveErr = inactiveNext.mock.calls[0][0];
    expect(inactiveErr?.statusCode).toBe(401);
    expect(inactiveErr?.message).toContain('bị khóa');

    const revokedMiddleware = createOptionalCustomerActor({
      verifyJwt: vi.fn().mockResolvedValue({
        id: 'user-1',
        role: ROLES.CUSTOMER,
        cinemaIds: [],
        tokenVersion: 1,
      }),
      authModel: {
        findUserById: vi.fn().mockResolvedValue({
          id: 'user-1',
          role: ROLES.CUSTOMER,
          is_active: true,
          token_version: 2,
        }),
        getUserCinemaIds: vi.fn().mockResolvedValue([]),
      },
    });
    const revokedReq = { headers: { authorization: 'Bearer valid.jwt.token' } };
    const revokedNext = vi.fn();

    await revokedMiddleware(revokedReq, {}, revokedNext);

    const revokedErr = revokedNext.mock.calls[0][0];
    expect(revokedErr?.statusCode).toBe(401);
    expect(revokedErr?.message).toContain('thu hồi');
  });

  it('returns 403 FORBIDDEN for authenticated non-customer roles', async () => {
    const middleware = createOptionalCustomerActor({
      verifyJwt: vi.fn().mockResolvedValue({
        id: 'staff-1',
        role: ROLES.STAFF,
        cinemaIds: [],
        tokenVersion: 0,
      }),
    });
    const req = { headers: { authorization: 'Bearer staff.jwt.token' } };
    const next = vi.fn();

    await middleware(req, {}, next);

    const err = next.mock.calls[0][0];
    expect(err?.statusCode).toBe(403);
    expect(err?.code).toBe('FORBIDDEN');
  });

  it('populates req.user, req.owner and req.actor for valid customer tokens', async () => {
    const middleware = createOptionalCustomerActor({
      verifyJwt: vi.fn().mockResolvedValue({
        id: 'cust-1',
        role: ROLES.CUSTOMER,
        cinemaIds: [],
        tokenVersion: 0,
      }),
    });
    const req = { headers: { authorization: 'Bearer customer.jwt.token' } };
    const next = vi.fn();

    await middleware(req, {}, next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toMatchObject({ id: 'cust-1', role: ROLES.CUSTOMER });
    expect(req.owner).toEqual({ type: 'customer', userId: 'cust-1' });
    expect(req.actor).toEqual({
      type: 'customer',
      userId: 'cust-1',
      role: ROLES.CUSTOMER,
      ownerKey: 'customer:cust-1',
    });
  });
});
