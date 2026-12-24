import { showId, seatId, holdAction } from './holdFixture';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { CheckoutPage } from '@/pages/CheckoutPage';

const options = [
  { id: 'solo', name: 'Solo', price: 65000, isActive: true },
  { id: 'couple', name: 'Couple', price: 109000, isActive: true },
];

function Fixture() {
  const { dispatch } = useBooking();
  function start() {
    dispatch({ type: 'INIT_SHOWTIME', payload: { showtimeId: showId } });
    dispatch({ type: 'TOGGLE_SEAT', payload: { id: seatId(0), label: 'D4', type: 'normal' } });
    dispatch(holdAction([{ id: seatId(0) }]));
    dispatch({ type: 'SET_STEP', payload: 'combos' });
  }
  return (
    <>
      <button onClick={start}>Chọn ghế</button>
      <CheckoutPage
        showtime={{ id: showId, startsAt: '2099-12-17T13:00:00Z' }}
        pricing={{ basePrice: 75000 }}
        comboOptions={options}
      />
    </>
  );
}

async function setup() {
  const user = userEvent.setup();
  render(
    <BookingProvider>
      <Fixture />
    </BookingProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Chọn ghế' }));
  return user;
}

it('removes only the combo reduced to zero and recalculates the total', async () => {
  const user = await setup();
  const summary = within(screen.getByRole('complementary'));
  await user.click(screen.getByRole('button', { name: 'Tăng số lượng Solo' }));
  await user.click(screen.getByRole('button', { name: 'Tăng số lượng Couple' }));
  expect(summary.getByText('249.000 ₫')).toBeVisible();
  const minus = screen.getByRole('button', { name: 'Giảm số lượng Solo' });
  await user.click(minus);
  expect(minus).toBeDisabled();
  expect(summary.queryByText(/Solo/)).not.toBeInTheDocument();
  expect(summary.getByText(/1 × Couple/)).toBeVisible();
  expect(summary.getByText('184.000 ₫')).toBeVisible();
});

it('disables increment at the quantity limit for that combo only', async () => {
  const user = await setup();
  const plus = screen.getByRole('button', { name: 'Tăng số lượng Solo' });
  for (let i = 0; i < 20; i++) await user.click(plus);
  expect(screen.getByLabelText('Số lượng Solo')).toHaveTextContent('20');
  expect(plus).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Tăng số lượng Couple' })).toBeEnabled();
});

it('allows checkout without any snacks', async () => {
  const user = await setup();
  await user.click(screen.getByRole('button', { name: 'Tiếp tục không chọn bắp nước' }));
  expect(screen.getByRole('heading', { name: 'Thông tin nhận vé' })).toBeVisible();
});
