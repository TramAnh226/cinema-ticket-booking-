import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { useSeatHold } from '../components/booking/useSeatHold';
import { useBooking } from '../contexts/BookingContext';
import { setInMemoryAccessToken, setInMemoryGuestToken } from '../lib/apiClient';

vi.mock('../contexts/AuthContext', () => ({
  useOptionalAuth: () => ({ isInitializing: false, user: null, accessToken: null }),
}));
vi.mock('../contexts/BookingContext', () => ({ useBooking: vi.fn() }));

afterEach(() => {
  setInMemoryGuestToken(null);
  setInMemoryAccessToken(null);
  vi.unstubAllGlobals();
});

it('reserves one Guest POST across SeatMap unmounts and hands off the late result', async () => {
  const showtimeId = 'b1254d8e-4433-45f8-aaa8-d52a91ff1001';
  const selectedSeats = [{ id: 'e085c962-424a-41a8-8ee8-3d984f17c101', label: 'A1' }];
  const client = new QueryClient();
  const dispatch = vi.fn();
  let job;
  const trackGuestHold = vi.fn((next) => {
    if (job) return false;
    job = next;
    return true;
  });
  useBooking.mockReturnValue({
    state: { showtimeId, selectedSeats, hold: null },
    dispatch,
    trackGuestHold,
  });
  setInMemoryGuestToken('guest-one');
  let finish;
  const http = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('fetch', http);
  const mount = () =>
    renderHook(() => useSeatHold(showtimeId, '2099-12-17T13:00:00Z'), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <MemoryRouter>{children}</MemoryRouter>
        </QueryClientProvider>
      ),
    });
  const first = mount();
  act(() => {
    first.result.current.submit();
    expect(job).toMatchObject({ showtimeId, selectedSeats, recover: expect.any(Function) });
    expect(http).not.toHaveBeenCalled();
  });
  await waitFor(() => expect(http).toHaveBeenCalledOnce());
  first.unmount();
  const second = mount();
  act(() => second.result.current.submit());
  expect(trackGuestHold).toHaveBeenCalledTimes(2);
  second.unmount();
  setInMemoryAccessToken('customer');
  const hold = {
    holdId: '40d623da-a9bc-4780-ac52-292a1e76c003',
    showtimeId,
    seatIds: [selectedSeats[0].id],
    expiresAt: '2099-12-17T12:10:00Z',
  };
  finish(Response.json({ data: hold }, { status: 201 }));
  await expect(job.promise).resolves.toEqual(hold);
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(dispatch).not.toHaveBeenCalled();
  expect(http).toHaveBeenCalledOnce();
  client.clear();
});
