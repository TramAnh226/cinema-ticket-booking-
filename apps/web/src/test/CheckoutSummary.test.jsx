import { showId, seatId, holdAction } from './holdFixture';
import { SEAT_TYPES } from '@cinema/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { CheckoutPage } from '@/pages/CheckoutPage';

const showtime = {
  id: showId,
  movieTitle: 'Mùa hè bên sông',
  format: '2D',
  cinemaName: 'CineVN Quận 1',
  screenName: 'Phòng 2',
  startsAt: '2099-12-17T13:00:00Z',
};

function BookingFixture() {
  const { dispatch } = useBooking();
  function selectSeats() {
    dispatch({ type: 'INIT_SHOWTIME', payload: { showtimeId: showtime.id } });
    for (const [index, label] of ['D4', 'D5'].entries()) {
      dispatch({
        type: 'TOGGLE_SEAT',
        payload: { id: seatId(index), label, type: SEAT_TYPES.NORMAL },
      });
    }
    dispatch(holdAction([{ id: seatId(0) }, { id: seatId(1) }]));
    dispatch({ type: 'SET_STEP', payload: 'combos' });
  }
  return (
    <>
      <button onClick={selectSeats}>Chọn ghế mẫu</button>
      <CheckoutPage
        showtime={showtime}
        pricing={{ basePrice: 75000 }}
        comboOptions={[{ id: 'solo', name: 'Combo Solo', price: 65000, isActive: true }]}
      />
    </>
  );
}

async function setup() {
  const user = userEvent.setup();
  render(
    <BookingProvider>
      <BookingFixture />
    </BookingProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Chọn ghế mẫu' }));
  return user;
}

it('shows the selected seats, local showtime and ticket total without combos', async () => {
  await setup();
  const seats = within(screen.getByRole('list', { name: 'Ghế đã chọn' }));
  expect(seats.getByText('D4')).toBeVisible();
  expect(seats.getByText('D5')).toBeVisible();
  expect(screen.getByText('20:00')).toBeVisible();
  expect(screen.getByText('2 vé thường')).toBeVisible();
  expect(screen.getAllByText('150.000 ₫')).toHaveLength(2);
  expect(screen.getByText('0 ₫')).toBeVisible();
});

it('updates the combo subtotal and estimate when the booking changes', async () => {
  const user = await setup();
  const plus = screen.getByRole('button', { name: 'Tăng số lượng Combo Solo' });
  await user.click(plus);
  await user.click(plus);
  expect(screen.getByText('150.000 ₫')).toBeVisible();
  expect(screen.getByText('130.000 ₫')).toBeVisible();
  expect(screen.getByText('280.000 ₫')).toBeVisible();
});
