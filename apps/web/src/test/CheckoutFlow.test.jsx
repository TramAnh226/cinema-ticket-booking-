import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { CheckoutPage } from '@/pages/CheckoutPage';

const guest = { fullName: 'Nguyễn An', email: 'an@example.com', phone: '0901234567' };
const customer = { ...guest, fullName: 'Trần Bình', id: 'member', role: 'customer' };
const option = { id: 'solo', name: 'Solo', isActive: true, price: 65000 };

function Fixture({
  onConfirm,
  member,
  seats = [{ id: 'd4', label: 'D4', type: 'normal' }],
  pricing = { basePrice: 75000 },
}) {
  const { dispatch } = useBooking();
  const { setSession } = useAuth();
  function start() {
    if (member) setSession(customer, 'demo');
    dispatch({ type: 'INIT_SHOWTIME', payload: { showtimeId: 'show' } });
    for (const seat of seats) dispatch({ type: 'TOGGLE_SEAT', payload: seat });
    dispatch({ type: 'SET_STEP', payload: 'combos' });
  }
  return (
    <>
      <button onClick={start}>Bắt đầu</button>
      <CheckoutPage
        showtime={{ id: 'show', startsAt: '2026-12-17T13:00:00Z' }}
        pricing={pricing}
        holdId="hold"
        comboOptions={[option]}
        onConfirm={onConfirm}
      />
    </>
  );
}

const button = (name) => screen.getByRole('button', { name });
const input = (name) => screen.getByRole('textbox', { name });
async function setup({
  member = false,
  withCombo = false,
  onConfirm = vi.fn(),
  seats,
  pricing,
} = {}) {
  const user = userEvent.setup();
  render(
    <AuthProvider skipInitialRefresh>
      <BookingProvider>
        <Fixture member={member} onConfirm={onConfirm} seats={seats} pricing={pricing} />
      </BookingProvider>
    </AuthProvider>,
  );
  const click = (name) => user.click(button(name));
  await click('Bắt đầu');
  if (withCombo) await click('Tăng số lượng Solo');
  await click(/^Tiếp tục/);
  async function fill() {
    await user.type(input(/Họ và tên/), guest.fullName);
    await user.type(input(/Email/), guest.email);
    await user.type(input(/Số điện thoại/), guest.phone);
  }
  return { click, user, fill, onConfirm };
}

it('requires name, valid email and a Vietnamese phone before review', async () => {
  const { user, click } = await setup();
  await user.type(input(/Email/), 'abc');
  await click('Xem lại đơn vé');
  expect(input(/Họ và tên/)).toHaveFocus();
  expect(input(/Email/)).toHaveAccessibleDescription('Email nhận vé không hợp lệ');
  expect(input(/Số điện thoại/)).toHaveAccessibleDescription('Số điện thoại không hợp lệ');
  expect(screen.queryByRole('button', { name: 'Thanh toán' })).not.toBeInTheDocument();
});

it('submits guest contact, combo IDs and the displayed estimate', async () => {
  const { click, fill, onConfirm } = await setup({ withCombo: true });
  await fill();
  await click('Xem lại đơn vé');
  expect(screen.getByText(guest.phone)).toBeVisible();
  expect(screen.getByText('140.000 ₫')).toBeVisible();
  await click('Thanh toán');
  expect(onConfirm).toHaveBeenCalledWith({
    holdId: 'hold',
    guest,
    combos: [{ comboId: 'solo', quantity: 1 }],
    expectedTotalAmount: 140000,
  });
});

it('uses the signed-in account and omits guest for a customer without snacks', async () => {
  const { click, onConfirm } = await setup({ member: true });
  expect(screen.getByText(customer.fullName)).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  await click('Xem lại đơn vé');
  await click('Thanh toán');
  expect(onConfirm.mock.calls[0][0]).toStrictEqual({
    holdId: 'hold',
    combos: [],
    expectedTotalAmount: 75000,
  });
});

it('preserves drafts while editing snacks and updates the reviewed contact', async () => {
  const { click, fill, user } = await setup();
  await fill();
  await click('Quay lại chọn bắp nước');
  await click('Tăng số lượng Solo');
  await click('Tiếp tục');
  expect(input(/Số điện thoại/)).toHaveValue(guest.phone);
  await click('Xem lại đơn vé');
  await click('Sửa thông tin người nhận vé');
  await user.clear(input(/Số điện thoại/));
  await user.type(input(/Số điện thoại/), '+84901234567');
  await click('Xem lại đơn vé');
  expect(screen.getByText('+84901234567')).toBeVisible();
  await click('Sửa bắp nước');
  await click('Giảm số lượng Solo');
  await click(/^Tiếp tục/);
  await click('Xem lại đơn vé');
  expect(screen.getByText('Không chọn bắp nước')).toBeVisible();
});

it('returns to the invalid guest field on 422, keeping the other values', async () => {
  const { click, fill } = await setup({
    onConfirm: vi.fn().mockRejectedValue({
      status: 422,
      details: { fieldErrors: { 'guest.email': ['Kiểm tra lại email'] } },
    }),
  });
  await fill();
  await click('Xem lại đơn vé');
  await click('Thanh toán');
  expect(await screen.findByText('Kiểm tra lại email')).toBeVisible();
  expect(input(/Email/)).toHaveFocus();
  expect(input(/Số điện thoại/)).toHaveValue(guest.phone);
});

it('blocks duplicate confirmation while waiting for a response', async () => {
  const { user, click, onConfirm } = await setup({
    member: true,
    onConfirm: vi.fn(() => new Promise(() => {})),
  });
  await click('Xem lại đơn vé');
  await user.dblClick(button('Thanh toán'));
  expect(button(/Đang xử lý/)).toBeDisabled();
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

it('uses showtime VIP and couple multipliers for the displayed and submitted totals', async () => {
  const { click, onConfirm } = await setup({
    member: true,
    withCombo: true,
    seats: [
      { id: 'd4', label: 'D4', type: 'vip' },
      { id: 'd5', label: 'D5', type: 'vip' },
      { id: 'e1', label: 'E1', type: 'couple' },
    ],
    pricing: { basePrice: 75000, formatSurcharge: 5000, vipMultiplier: 1.5, coupleMultiplier: 2 },
  });
  await click('Xem lại đơn vé');
  // Two VIP seats at 117,500 each and one couple seat at 155,000, plus one Solo.
  expect(screen.getByText('390.000 ₫')).toBeVisible();
  expect(screen.getByText('455.000 ₫')).toBeVisible();
  await click('Thanh toán');
  expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ expectedTotalAmount: 455000 }));
});

it('blocks checkout when a selected seat has no showtime multiplier', async () => {
  const user = userEvent.setup();
  render(
    <AuthProvider skipInitialRefresh>
      <BookingProvider>
        <Fixture
          seats={[{ id: 'e1', label: 'E1', type: 'couple' }]}
          pricing={{ basePrice: 75000 }}
        />
      </BookingProvider>
    </AuthProvider>,
  );
  await user.click(button('Bắt đầu'));
  expect(screen.getByText('Chưa có giá vé cho suất chiếu này.')).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Tiếp tục/ })).not.toBeInTheDocument();
});

it('blocks checkout when the format surcharge is a string', async () => {
  const user = userEvent.setup();
  render(
    <AuthProvider skipInitialRefresh>
      <BookingProvider>
        <Fixture pricing={{ basePrice: 75000, formatSurcharge: '5000' }} />
      </BookingProvider>
    </AuthProvider>,
  );
  await user.click(button('Bắt đầu'));
  expect(screen.getByText('Chưa có giá vé cho suất chiếu này.')).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Tiếp tục/ })).not.toBeInTheDocument();
});
