import { afterEach, expect, it, vi } from 'vitest';
import { setInMemoryAccessToken, setInMemoryGuestToken } from '@/lib/apiClient';
import { bookingFailure, postBooking, prepareBooking } from '@/lib/checkoutBookingApi';
import { holdAction, seatId, holdId } from './holdFixture';

const guest = { user: null, accessToken: null };
const member = { user: { id: 'user', role: 'customer' }, accessToken: 'jwt' };
const contact = { fullName: ' An ', email: 'An@Example.com', phone: '0901234567' };
const input = {
  holdId,
  combos: [],
  expectedTotalAmount: 75000,
  guest: contact,
  seatIds: [seatId(0)],
};
const makeHold = () => holdAction([{ id: seatId(0) }]).payload;
const receipt = {
  bookingId: seatId(3),
  bookingCode: 'K7M4Q9XT2P',
  status: 'pending_payment',
  seatSubtotal: 75000,
  comboSubtotal: 0,
  totalAmount: 75000,
  paymentUrl: null,
  paymentExpiresAt: null,
};
const created = () => Response.json({ data: receipt }, { status: 201 });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setInMemoryAccessToken(null);
  setInMemoryGuestToken(null);
});

it('freezes the normalized Guest request without seat IDs and reuses the same key after expiry', async () => {
  setInMemoryGuestToken('fixture');
  const hold = makeHold();
  const attempt = prepareBooking(guest, hold, input);
  const request = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(created());
  vi.stubGlobal('fetch', request);
  await expect(postBooking(guest, attempt)).rejects.toMatchObject({
    message: 'Không thể kết nối đến máy chủ. Vui lòng thử lại.',
    cause: expect.objectContaining({ message: 'offline' }),
  });
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(hold.expiresAt) + 100);
  await expect(postBooking(guest, attempt)).resolves.toEqual({ data: receipt });
  const [first, second] = request.mock.calls.map(([, opts]) => opts);
  expect(first.body).toBe(second.body);
  expect(JSON.parse(first.body)).toEqual({
    holdId,
    guest: { ...contact, fullName: 'An', email: 'an@example.com' },
    combos: [],
    expectedTotalAmount: 75000,
  });
  expect(first.headers.get('Idempotency-Key')).toBe(attempt.key);
  expect(second.headers.get('Idempotency-Key')).toBe(attempt.key);
  expect(first.headers.get('X-Guest-Token')).toBe('fixture');
  expect(first.headers.has('Authorization')).toBe(false);
});
it('never sends a guest field or guest token for a customer', async () => {
  setInMemoryAccessToken('jwt');
  setInMemoryGuestToken('fixture');
  const request = vi.fn().mockResolvedValueOnce(created());
  vi.stubGlobal('fetch', request);
  await postBooking(member, prepareBooking(member, makeHold(), input));
  const [, opts] = request.mock.calls[0];
  expect(opts.headers.get('Authorization')).toBe('Bearer jwt');
  expect(opts.headers.has('X-Guest-Token')).toBe(false);
  expect(JSON.parse(opts.body)).toEqual({ holdId, combos: [], expectedTotalAmount: 75000 });
});
it('refreshes only the same customer and keeps the original key', async () => {
  setInMemoryAccessToken('jwt');
  const updated = { ...member, accessToken: 'new' };
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: { code: 'INVALID_TOKEN' } }, { status: 401 }))
    .mockResolvedValueOnce(Response.json(updated))
    .mockResolvedValueOnce(created());
  vi.stubGlobal('fetch', request);
  const op = prepareBooking(member, makeHold(), input);
  await postBooking(member, op);
  expect(request.mock.calls[2][1].headers.get('Authorization')).toBe('Bearer new');
  expect(request.mock.calls[2][1].headers.get('Idempotency-Key')).toBe(op.key);
});
it('stops after refresh resolves to a different account', async () => {
  setInMemoryAccessToken('jwt');
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: { code: 'INVALID_TOKEN' } }, { status: 401 }))
    .mockResolvedValueOnce(
      Response.json({ user: { ...member.user, id: 'other' }, accessToken: 'other' }),
    );
  vi.stubGlobal('fetch', request);
  await expect(
    postBooking(member, prepareBooking(member, makeHold(), input)),
  ).rejects.toMatchObject({ code: 'BOOKING_SESSION_CHANGED' });
  expect(request).toHaveBeenCalledTimes(2);
});
it('never replays with another Guest session', async () => {
  setInMemoryGuestToken('old');
  const op = prepareBooking(guest, makeHold(), input);
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  setInMemoryGuestToken('next');
  await expect(postBooking(guest, op)).rejects.toMatchObject({ code: 'BOOKING_SESSION_CHANGED' });
  expect(request).not.toHaveBeenCalled();
});
it('does not start another operation after expiry or replay after key retention', async () => {
  setInMemoryGuestToken('fixture');
  const hold = makeHold();
  const op = prepareBooking(guest, hold, input);
  vi.spyOn(Date, 'now').mockReturnValue(op.startedAt + 86400000);
  expect(() => prepareBooking(guest, hold, input)).toThrow();
  await expect(postBooking(guest, op)).rejects.toMatchObject({ code: 'BOOKING_SESSION_CHANGED' });
});
it('rejects a repeated combo before POST', () => {
  setInMemoryGuestToken('fixture');
  const item = { comboId: seatId(2), quantity: 1 };
  expect(() => prepareBooking(guest, makeHold(), { ...input, combos: [item, item] })).toThrow();
});
it.each([{}, { ...receipt, totalAmount: 90000 }, { ...receipt, status: 'confirmed' }])(
  'keeps invalid receipts unresolved %#',
  async (data) => {
    setInMemoryGuestToken('fixture');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data }, { status: 201 })));
    await expect(postBooking(guest, prepareBooking(guest, makeHold(), input))).rejects.toThrow();
  },
);
it.each([
  [409, 'REQUEST_IN_PROGRESS'],
  [408, 'TIMEOUT'],
  [500, 'INTERNAL_SERVER_ERROR'],
  [429, 'RATE_LIMITED'],
])('preserves uncertain attempts on %s %s', (status, code) => {
  expect(bookingFailure({ status, code, retryAfter: 7 })).toMatchObject({
    status: 'uncertain',
    retryAt: expect.any(Number),
  });
});
