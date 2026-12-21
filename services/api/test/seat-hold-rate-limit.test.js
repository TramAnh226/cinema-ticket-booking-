import '../src/openapi/extendZod.js';
import { randomUUID } from 'node:crypto';
import { ROLES } from '@cinema/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/services/token.service.js';

const path = '/api/v1/seat-holds';
const customerToken = () => signAccessToken({ userId: randomUUID(), role: ROLES.CUSTOMER });

function setup() {
  const transferHold = vi.fn().mockResolvedValue({ status: 200, headers: {}, body: { data: {} } });
  const app = createApp({
    guestSessionModel: {
      findGuestSessionByHash: async () => ({ expires_at: new Date(Date.now() + 60_000) }),
    },
    seatHoldService: { transferHold },
    seatHoldTransferRateLimitMax: 1,
    seatHoldRateLimitMax: 1,
  });
  const put = (token) =>
    request(app).put(`${path}/${randomUUID()}/owner`).auth(token, { type: 'bearer' });
  return { app, put, transferHold };
}

describe('Seat Hold read and release rate limits', () => {
  it.each(['GET', 'DELETE'])(
    'limits %s by IP across customers and returns Retry-After',
    async (method) => {
      const getActiveHold = vi.fn().mockResolvedValue({ status: 200, body: { data: null } });
      const releaseHold = vi.fn().mockResolvedValue(undefined);
      const app = createApp({
        seatHoldService: { getActiveHold, releaseHold },
        seatPollingRateLimitMax: 1,
        seatHoldReleaseRateLimitMax: 1,
      });
      const send = (token) => {
        const req =
          method === 'GET'
            ? request(app).get(path + '/active')
            : request(app).delete(path + '/' + randomUUID());
        return req.auth(token, { type: 'bearer' });
      };
      await send(await customerToken()).expect(method === 'GET' ? 200 : 204);
      const denied = await send(await customerToken()).expect(429);
      expect(denied.body.error.code).toBe('RATE_LIMITED');
      expect(Number(denied.headers['retry-after'])).toBeGreaterThan(0);
      expect(method === 'GET' ? getActiveHold : releaseHold).toHaveBeenCalledOnce();
    },
  );
});

describe('PUT /seat-holds/:id/owner rate limit', () => {
  it('counts authenticated transfers per customer across holds and guest sessions', async () => {
    const { put, transferHold } = setup();
    const token = await customerToken();
    await put(token).expect(401);
    await put(token).set('X-Guest-Token', randomUUID()).expect(200);

    const blocked = await put(token).set('X-Guest-Token', randomUUID()).expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(transferHold).toHaveBeenCalledOnce();

    await put(await customerToken())
      .set('X-Guest-Token', randomUUID())
      .expect(200);
  });

  it.each(['POST', 'PUT'])('keeps quotas independent when %s runs first', async (first) => {
    const { app, put } = setup();
    const token = await customerToken();
    // An invalid body exercises the POST limit without creating a hold or acquiring a key.
    const post = () => request(app).post(path).auth(token, { type: 'bearer' }).send({}).expect(422);
    const transfer = () => put(token).set('X-Guest-Token', randomUUID()).expect(200);

    if (first === 'POST') await post();
    await transfer();
    if (first === 'PUT') await post();
  });
});
