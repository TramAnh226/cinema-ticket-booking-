import { useEffect } from 'react';
import { MemoryRouter } from 'react-router';
import { showId, seatId, holdId as defaultHoldId, holdAction } from './holdFixture';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { CheckoutPage } from '@/pages/CheckoutPage';

const guest = { fullName: 'Nguyễn An', email: 'an@example.com', phone: '0901234567' };
const customer = { ...guest, fullName: 'Trần Bình', id: 'member', role: 'customer' };
const option = { id: 'solo', name: 'Solo', isActive: true, price: 65000 };

function Fixture({
  holdId = defaultHoldId,
  expiresAt,
  comboOptions = [option],
  startAtSeats,
  onConfirm,
  member,
  seats = [{ id: 'd4', label: 'D4', type: 'normal' }],
  pricing = { basePrice: 75000 },
}) {
  const { state, dispatch } = useBooking();
  useEffect(() => {
    if (state.selectedSeats.length && holdId)
      dispatch(holdAction(state.selectedSeats, { holdId, ...(expiresAt && { expiresAt }) }));
  }, [dispatch, holdId, expiresAt, state.selectedSeats]);
  const { setSession } = useAuth();
  function start() {
    if (member) setSession(customer, 'demo');
    dispatch({ type: 'INIT_SHOWTIME', payload: { showtimeId: showId } });
    seats.forEach((seat, index) =>
      dispatch({ type: 'TOGGLE_SEAT', payload: { ...seat, id: seatId(index) } }),
    );
    if (!startAtSeats) dispatch({ type: 'SET_STEP', payload: 'combos' });
  }
  return (
    <>
      <button onClick={start}>Bắt đầu</button>
      <span data-testid="active-hold">{state.hold?.holdId}</span>
      <MemoryRouter>
        <CheckoutPage
          showtime={{ id: showId, startsAt: '2099-12-17T13:00:00Z' }}
          pricing={pricing}
          comboOptions={comboOptions}
          onConfirm={onConfirm}
        />
      </MemoryRouter>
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

it('requires name, valid email and a Vietnamese phone before payment', async () => {
  const { user, click, onConfirm } = await setup();
  await user.type(input(/Email/), 'abc');
  await click(/^Thanh toán/);
  expect(input(/Họ và tên/)).toHaveFocus();
  expect(input(/Email/)).toHaveAccessibleDescription('Email nhận vé không hợp lệ');
  expect(input(/Số điện thoại/)).toHaveAccessibleDescription('Số điện thoại không hợp lệ');
  expect(onConfirm).not.toHaveBeenCalled();
});

it('submits guest contact, combo IDs and the displayed estimate', async () => {
  const { click, fill, onConfirm } = await setup({ withCombo: true });
  await fill();
  expect(input(/Số điện thoại/)).toBeVisible();
  expect(screen.getByText('140.000 ₫')).toBeVisible();
  await click(/^Thanh toán/);
  expect(onConfirm).toHaveBeenCalledWith({
    holdId: defaultHoldId,
    guest,
    combos: [{ comboId: 'solo', quantity: 1 }],
    expectedTotalAmount: 140000,
  });
});

it('uses the signed-in account and omits guest for a customer without snacks', async () => {
  const { click, onConfirm } = await setup({ member: true });
  expect(screen.getByText(customer.fullName)).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  await click(/^Thanh toán/);
  expect(onConfirm.mock.calls[0][0]).toStrictEqual({
    holdId: defaultHoldId,
    combos: [],
    expectedTotalAmount: 75000,
  });
});

it('preserves drafts while editing snacks and keeps the edited contact', async () => {
  const { click, fill, user } = await setup();
  await fill();
  await click('Quay lại chọn bắp nước');
  await click('Tăng số lượng Solo');
  await click('Tiếp tục');
  expect(input(/Số điện thoại/)).toHaveValue(guest.phone);
  expect(screen.getByRole('heading', { name: 'Thông tin nhận vé' })).toBeVisible();
  await user.clear(input(/Số điện thoại/));
  await user.type(input(/Số điện thoại/), '+84901234567');
  expect(screen.getByDisplayValue('+84901234567')).toBeVisible();
  await click('Quay lại chọn bắp nước');
  await click('Giảm số lượng Solo');
  await click(/^Tiếp tục/);
  expect(input(/Số điện thoại/)).toHaveValue('+84901234567');
  expect(button(/^Thanh toán 75/)).toBeEnabled();
});

it('returns to the invalid guest field on 422, keeping the other values', async () => {
  const { click, fill } = await setup({
    onConfirm: vi.fn().mockRejectedValue({
      status: 422,
      details: { fieldErrors: { 'guest.email': ['Kiểm tra lại email'] } },
    }),
  });
  await fill();
  await click(/^Thanh toán/);
  expect(await screen.findByText('Kiểm tra lại email')).toBeVisible();
  expect(input(/Email/)).toHaveFocus();
  expect(input(/Số điện thoại/)).toHaveValue(guest.phone);
});

it('blocks duplicate confirmation while waiting for a response', async () => {
  const { user, onConfirm } = await setup({
    member: true,
    onConfirm: vi.fn(() => new Promise(() => {})),
  });
  await user.dblClick(button(/^Thanh toán/));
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
  // Two VIP seats at 117,500 each and one couple seat at 155,000, plus one Solo.
  expect(screen.getByText('390.000 ₫')).toBeVisible();
  expect(screen.getByText('455.000 ₫')).toBeVisible();
  await click(/^Thanh toán/);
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

it('opens snacks from the default seats step after seat selection', async () => {
  const user = userEvent.setup();
  render(
    <AuthProvider skipInitialRefresh>
      <BookingProvider>
        <Fixture startAtSeats />
      </BookingProvider>
    </AuthProvider>,
  );
  await user.click(button('Bắt đầu'));
  expect(button('Tăng số lượng Solo')).toBeEnabled();
  await user.click(button(/^Tiếp tục/));
  expect(input(/Email/)).toBeVisible();
});

it('keeps selections across pages but requires removal of explicitly inactive snacks', async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn();
  const tea = { id: 'tea', name: 'Trà', price: 20000, isActive: true };
  const view = (options) => (
    <AuthProvider skipInitialRefresh>
      <BookingProvider>
        <Fixture member onConfirm={onConfirm} comboOptions={options} />
      </BookingProvider>
    </AuthProvider>
  );
  const { rerender } = render(view([option, tea]));
  const click = (name) => user.click(button(name));
  await click('Bắt đầu');
  await click('Tăng số lượng Solo');
  await click('Tăng số lượng Trà');
  await click('Tiếp tục');
  rerender(view([tea]));
  expect(screen.getByText('160.000 ₫')).toBeVisible();
  expect(button(/^Thanh toán/)).toBeEnabled();
  rerender(view([{ ...option, isActive: false }, tea]));
  expect(screen.queryByRole('button', { name: /^Thanh toán/ })).not.toBeInTheDocument();
  expect(button('Tiếp tục')).toBeDisabled();
  expect(screen.getByText('95.000 ₫')).toBeVisible();
  expect(onConfirm).not.toHaveBeenCalled();
  await click('Bỏ khỏi đơn: Solo');
  await click('Tiếp tục');
  await click(/^Thanh toán/);
  expect(onConfirm).toHaveBeenCalledWith({
    holdId: defaultHoldId,
    combos: [{ comboId: 'tea', quantity: 1 }],
    expectedTotalAmount: 95000,
  });
});

it('handles unavailable combo IDs from Booking even with stale options and preserves guest contact', async () => {
  const { click, fill, onConfirm } = await setup({
    withCombo: true,
    onConfirm: vi.fn().mockRejectedValueOnce({
      status: 409,
      code: 'COMBO_UNAVAILABLE',
      message: 'Solo đã hết.',
      details: { comboIds: ['solo'] },
    }),
  });
  await fill();
  await click(/^Thanh toán/);
  expect(await screen.findByText('Solo đã hết.')).toBeVisible();
  await click('Bỏ khỏi đơn: Solo');
  expect(screen.queryByRole('button', { name: 'Tăng số lượng Solo' })).not.toBeInTheDocument();
  await click(/^Tiếp tục/);
  expect(input(/Email/)).toHaveValue(guest.email);
  await click(/^Thanh toán/);
  expect(onConfirm).toHaveBeenLastCalledWith({
    holdId: defaultHoldId,
    guest,
    combos: [],
    expectedTotalAmount: 75000,
  });
});

it('shows known conflicts and allows correction after a definitive rejection', async () => {
  const { click } = await setup({
    member: true,
    onConfirm: vi
      .fn()
      .mockRejectedValueOnce({
        status: 409,
        code: 'PRICE_CHANGED',
        message: 'Giá vé vừa thay đổi.',
      })
      .mockRejectedValueOnce({ status: 422 })
      .mockRejectedValueOnce({ status: 409, code: 'HOLD_EXPIRED' }),
  });
  await click(/^Thanh toán/);
  expect(await screen.findByText('Giá vé vừa thay đổi.')).toBeVisible();
  await click(/^Thanh toán/);
  expect(await screen.findByText(/Chưa thể xác nhận/)).toBeVisible();
  await click(/^Thanh toán/);
  expect(await screen.findByText(/Đã hết thời gian giữ ghế/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Thanh toán/ })).not.toBeInTheDocument();
});

it('blocks synchronous re-entry before the pending button renders', async () => {
  const onConfirm = vi.fn().mockImplementationOnce(() => button(/^Thanh toán/).click());
  const { click } = await setup({ member: true, onConfirm });
  await click(/^Thanh toán/);
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

it('isolates combo rejections by hold, including late responses, without losing guest input', async () => {
  const user = userEvent.setup();
  const sold = {
    status: 409,
    code: 'COMBO_UNAVAILABLE',
    message: 'Solo đã hết.',
    details: { comboIds: ['solo'] },
  };
  let rejectPrevious;
  const onConfirm = vi
    .fn()
    .mockRejectedValueOnce(sold)
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectPrevious = reject;
        }),
    );
  const view = (holdId) => (
    <AuthProvider skipInitialRefresh>
      <BookingProvider>
        <Fixture holdId={holdId} onConfirm={onConfirm} />
      </BookingProvider>
    </AuthProvider>
  );
  const { rerender } = render(view('40d623da-a9bc-4780-ac52-292a1e76c010'));
  const click = (name) => user.click(button(name));
  await click('Bắt đầu');
  await click('Tăng số lượng Solo');
  await click('Tiếp tục');
  await user.type(input(/Họ và tên/), guest.fullName);
  rerender(view('40d623da-a9bc-4780-ac52-292a1e76c011'));
  await click('Tiếp tục');
  expect(input(/Họ và tên/)).toHaveValue(guest.fullName);
  await user.type(input(/Email/), guest.email);
  await user.type(input(/Số điện thoại/), guest.phone);
  await click(/^Thanh toán/);
  expect(await screen.findByText(sold.message)).toBeVisible();
  expect(button('Bỏ khỏi đơn: Solo')).toBeVisible();
  rerender(view('40d623da-a9bc-4780-ac52-292a1e76c012'));
  await click('Tiếp tục');
  expect(screen.queryByText(sold.message)).not.toBeInTheDocument();
  expect(screen.getByText('140.000 ₫')).toBeVisible();
  await click(/^Thanh toán/);
  expect(button(/Đang xử lý/)).toBeDisabled();
  rerender(view('40d623da-a9bc-4780-ac52-292a1e76c013'));
  await click('Tiếp tục');
  expect(button(/^Thanh toán/)).toBeEnabled();
  await act(async () => {
    rejectPrevious(sold);
  });
  expect(screen.queryByText(sold.message)).not.toBeInTheDocument();
  await click(/^Thanh toán/);
  expect(onConfirm).toHaveBeenLastCalledWith({
    holdId: '40d623da-a9bc-4780-ac52-292a1e76c013',
    guest,
    combos: [{ comboId: 'solo', quantity: 1 }],
    expectedTotalAmount: 140000,
  });
});

function priceFixture(member = true) {
  const onConfirm = vi.fn();
  const view = (price, basePrice) => (
    <AuthProvider skipInitialRefresh>
      <BookingProvider>
        <Fixture
          member={member}
          onConfirm={onConfirm}
          pricing={{ basePrice }}
          comboOptions={[{ ...option, price }]}
        />
      </BookingProvider>
    </AuthProvider>
  );
  const { rerender } = render(view(65000, 75000));
  const user = userEvent.setup();
  return {
    user,
    click: (name) => user.click(button(name)),
    onConfirm,
    update: (price, basePrice = 75000) => rerender(view(price, basePrice)),
  };
}

it('submits only the displayed price and cancels a press interrupted by a new quote', async () => {
  const { user, click, update, onConfirm } = priceFixture();
  await click('Bắt đầu');
  await click('Tăng số lượng Solo');
  await click('Tiếp tục');
  update(80000);
  expect(screen.getByText('140.000 ₫')).toBeVisible();
  expect(screen.getByText('155.000 ₫')).toBeVisible();
  const pay = button(/Thanh toán 155\.000\s₫/);
  await user.pointer({ target: pay, keys: '[MouseLeft>]' });
  update(70000, 85000);
  expect(screen.getByRole('alert')).toHaveTextContent('75.000 ₫ thành 85.000 ₫');
  await user.pointer({ target: button(/Thanh toán 155\.000\s₫/), keys: '[/MouseLeft]' });
  update(70000, 80000);
  expect(onConfirm).not.toHaveBeenCalled();
  await click(/Thanh toán 150\.000\s₫/);
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(onConfirm).toHaveBeenCalledWith({
    holdId: defaultHoldId,
    combos: [{ comboId: 'solo', quantity: 1 }],
    expectedTotalAmount: 150000,
  });
});

it('keeps guest input when ticket prices change and clears the notice if the price reverts', async () => {
  const { user, click, update } = priceFixture(false);
  await click('Bắt đầu');
  await click(/^Tiếp tục/);
  await user.type(input(/Họ và tên/), guest.fullName);
  update(80000, 70000);
  expect(screen.getByRole('alert')).toHaveTextContent('75.000 ₫ thành 70.000 ₫');
  expect(input(/Họ và tên/)).toHaveValue(guest.fullName);
  update(80000);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(input(/Họ và tên/)).toHaveValue(guest.fullName);
});

it('never accepts a missing price as zero and clears the warning when the last portion is removed', async () => {
  const { click, update } = priceFixture();
  await click('Bắt đầu');
  await click('Tăng số lượng Solo');
  update(null);
  expect(screen.getByRole('alert')).toHaveTextContent('Chưa có giá cho Solo');
  expect(button('Tiếp tục')).toBeDisabled();
  await click('Giảm một phần Solo');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('accepts the changed ticket price only after valid guest submission', async () => {
  const { user, click, update, onConfirm } = priceFixture(false);
  await click('Bắt đầu');
  await click(/^Tiếp tục/);
  update(65000, 90000);
  await click(/^Thanh toán 90/);
  expect(input(/Họ và tên/)).toHaveFocus();
  expect(button(/^Thanh toán 90/)).toBeEnabled();
  await user.type(input(/Họ và tên/), guest.fullName);
  await user.type(input(/Email/), guest.email);
  await user.type(input(/Số điện thoại/), guest.phone);
  await click(/^Thanh toán 90/);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(onConfirm).toHaveBeenCalledWith({
    holdId: defaultHoldId,
    guest,
    combos: [],
    expectedTotalAmount: 90000,
  });
});

it('reviews updated customer prices with one action without sending the order', async () => {
  const { click, update, onConfirm } = priceFixture();
  await click('Bắt đầu');
  await click('Tăng số lượng Solo');
  await click('Tiếp tục');
  update(80000);
  expect(screen.queryByRole('button', { name: 'Đồng ý với giá mới' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Kiểm tra thông tin' })).toBeVisible();
  expect(button(/^Thanh toán 155/)).toBeEnabled();
  expect(onConfirm).not.toHaveBeenCalled();
});

it.each([
  [false, 'Thông tin nhận vé'],
  [true, 'Kiểm tra thông tin'],
])(
  'shows completed seat selection before both checkout steps for member=%s',
  async (member, title) => {
    const { click, onConfirm } = await setup({ member });
    const progress = screen.getByRole('list', { name: 'Tiến trình đặt vé' });
    expect(progress.children).toHaveLength(3);
    expect(progress.children[0]).toHaveTextContent(/Đã hoàn thành.*Chọn ghế/);
    expect(progress.children[2]).toHaveAttribute('aria-current', 'step');
    expect(progress.querySelector('[aria-current="step"]')).toHaveTextContent(title);
    expect(screen.getByRole('heading', { name: title })).toBeVisible();
    expect(button(/^Thanh toán 75/)).toBeEnabled();
    await click('Quay lại chọn bắp nước');
    expect(progress.children[1]).toHaveAttribute('aria-current', 'step');
    expect(progress.children[1]).toHaveTextContent('Bắp nước');
    expect(progress.children[0]).toHaveTextContent(/Đã hoàn thành.*Chọn ghế/);
    expect(onConfirm).not.toHaveBeenCalled();
  },
);

it('requires deliberate guest payment and locks edits while submitting', async () => {
  const { fill, user, onConfirm } = await setup({ onConfirm: vi.fn(() => new Promise(() => {})) });
  await fill();
  await user.keyboard('{Enter}');
  expect(onConfirm).not.toHaveBeenCalled();
  button(/^Thanh toán/).focus();
  await user.keyboard('{Enter}');
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(input(/Email/)).toHaveAttribute('readonly');
  expect(button('Quay lại chọn bắp nước')).toBeDisabled();
});

it('does not submit or validate the guest form when continuing from snacks', async () => {
  const { user, click, fill, onConfirm } = await setup();
  expect(input(/Họ và tên/)).toHaveAttribute('aria-invalid', 'false');
  await fill();
  await click('Quay lại chọn bắp nước');
  await click(/^Tiếp tục/);
  expect(onConfirm).not.toHaveBeenCalled();
  expect(input(/Email/)).toHaveValue(guest.email);
  await user.click(button(/^Thanh toán/));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});
it('hides payment if the selected seat loses its valid price during contact entry', async () => {
  const { click, update, onConfirm } = priceFixture();
  await click('Bắt đầu');
  await click(/^Tiếp tục/);
  update(65000, null);
  expect(screen.getByText('Chưa có giá vé cho suất chiếu này.')).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Thanh toán/ })).not.toBeInTheDocument();
  expect(onConfirm).not.toHaveBeenCalled();
});

it.each(['price', 'inactive'])(
  'keeps the submitted order locked in flight during a %s refresh',
  async (change) => {
    const user = userEvent.setup();
    let finish;
    const onConfirm = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const view = (refresh) => (
      <AuthProvider skipInitialRefresh>
        <BookingProvider>
          <Fixture
            member
            onConfirm={onConfirm}
            pricing={{ basePrice: refresh ? 90000 : 75000 }}
            comboOptions={[
              {
                ...option,
                price: refresh ? 80000 : 65000,
                isActive: !(refresh && change === 'inactive'),
              },
            ]}
          />
        </BookingProvider>
      </AuthProvider>
    );
    const { rerender } = render(view(false));
    for (const label of ['Bắt đầu', 'Tăng số lượng Solo', 'Tiếp tục', /^Thanh toán 140/])
      await user.click(button(label));
    rerender(view(true));
    expect(button(/Đang xử lý/)).toBeDisabled();
    expect(button('Quay lại chọn bắp nước')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Bỏ khỏi đơn/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('140.000 ₫', { selector: 'dd[aria-live]' })).toBeVisible();
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ expectedTotalAmount: 140000 }),
    );
    await act(async () => finish());
    if (change === 'inactive') expect(button('Bỏ khỏi đơn: Solo')).toBeEnabled();
    else expect(button(/^Thanh toán 170/)).toBeEnabled();
  },
);

it.each([
  { basePrice: -1 },
  { basePrice: 75000, formatSurcharge: -1 },
  { basePrice: 75000, vipMultiplier: 0 },
])('blocks invalid ticket pricing %j', async (pricing) => {
  const user = userEvent.setup();
  render(
    <AuthProvider skipInitialRefresh>
      <BookingProvider>
        <Fixture
          pricing={pricing}
          seats={[
            { id: 'D4', label: 'D4', type: pricing.vipMultiplier === undefined ? 'normal' : 'vip' },
          ]}
        />
      </BookingProvider>
    </AuthProvider>,
  );
  await user.click(button('Bắt đầu'));
  expect(screen.getByText('Chưa có giá vé cho suất chiếu này.')).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Tiếp tục/ })).not.toBeInTheDocument();
});

describe('C2d hold lifetime', () => {
  afterEach(() => vi.useRealTimers());
  function startHold(ms, { member = false, onConfirm = vi.fn(), holdId = defaultHoldId } = {}) {
    vi.useFakeTimers();
    const view = (id, remaining) => (
      <AuthProvider skipInitialRefresh>
        <BookingProvider>
          <Fixture
            holdId={id}
            expiresAt={new Date(Date.now() + remaining).toISOString()}
            member={member}
            onConfirm={onConfirm}
          />
        </BookingProvider>
      </AuthProvider>
    );
    const { rerender } = render(view(holdId, ms));
    fireEvent.click(button('Bắt đầu'));
    return { onConfirm, replace: (id, remaining) => rerender(view(id, remaining)) };
  }
  const clock = () => screen.getByRole('timer');
  const advance = (ms) => act(() => vi.advanceTimersByTime(ms));
  it('blocks checkout without a hold and offers the same showtime seat map', () => {
    startHold(10000, { holdId: null });
    expect(screen.getByRole('link', { name: 'Chọn lại ghế' })).toHaveAttribute(
      'href',
      '/showtimes/' + showId + '/seats',
    );
    expect(screen.queryByRole('button', { name: /Tiếp tục/ })).not.toBeInTheDocument();
  });
  it('never restarts an already expired hold returned by a replay', () => {
    startHold(-1);
    expect(screen.getByRole('alert')).toHaveTextContent('Đã hết thời gian giữ ghế');
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByTestId('active-hold')).toBeEmptyDOMElement();
  });
  it('uses the absolute deadline across steps, rounds up and warns at two minutes', () => {
    startHold(120500);
    expect(clock()).toHaveTextContent('02:01');
    fireEvent.click(button(/^Tiếp tục/));
    advance(500);
    expect(clock()).toHaveTextContent('02:00');
    expect(screen.getByText('Sắp hết giờ giữ ghế')).toBeVisible();
    fireEvent.click(button('Quay lại chọn bắp nước'));
    advance(119999);
    expect(clock()).toHaveTextContent('00:01');
    advance(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Đã hết thời gian');
    expect(screen.queryByRole('button', { name: /Tiếp tục/ })).not.toBeInTheDocument();
  });
  it('resyncs a suspended tab and blocks expired guest contact', () => {
    startHold(600000);
    fireEvent.click(button(/^Tiếp tục/));
    fireEvent.change(input(/Họ và tên/), { target: { value: guest.fullName } });
    vi.setSystemTime(Date.now() + 600001);
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByRole('alert')).toHaveTextContent('Đã hết thời gian');
    expect(screen.queryByRole('button', { name: /Thanh toán/ })).not.toBeInTheDocument();
  });
  it('checks the deadline again on payment before a delayed timer fires', () => {
    const { onConfirm } = startHold(500, { member: true });
    fireEvent.click(button(/^Tiếp tục/));
    vi.setSystemTime(Date.now() + 500);
    fireEvent.click(button(/^Thanh toán/));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Đã hết thời gian');
  });
  it('cancels the old timer on replacement and submits only the new hold', async () => {
    const { replace, onConfirm } = startHold(1000, { member: true });
    replace(showId, 60000);
    advance(1000);
    expect(clock()).toHaveTextContent('00:59');
    fireEvent.click(button(/^Tiếp tục/));
    await act(async () => fireEvent.click(button(/^Thanh toán/)));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ holdId: showId }));
  });
  it('ignores a late expiry response belonging to the previous hold', async () => {
    let reject;
    const { replace } = startHold(5000, {
      member: true,
      onConfirm: () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    });
    fireEvent.click(button(/^Tiếp tục/));
    fireEvent.click(button(/^Thanh toán/));
    replace(showId, 60000);
    await act(async () => reject({ status: 409, code: 'HOLD_EXPIRED' }));
    expect(screen.getByTestId('active-hold')).toHaveTextContent(showId);
    fireEvent.click(button(/^Tiếp tục/));
    expect(button(/^Thanh toán/)).toBeEnabled();
  });
  it.each([
    new TypeError('offline'),
    { status: 503 },
    { status: 409, code: 'REQUEST_IN_PROGRESS' },
    null,
  ])('keeps an uncertain booking locked across expiry %j', async (error) => {
    let fail;
    const { onConfirm } = startHold(1000, {
      member: true,
      onConfirm: vi.fn(
        () =>
          new Promise((_, reject) => {
            fail = reject;
          }),
      ),
    });
    fireEvent.click(button(/^Tiếp tục/));
    fireEvent.click(button(/^Thanh toán/));
    if (error instanceof TypeError) advance(1000);
    await act(async () => fail(error));
    advance(2000);
    expect(screen.getByText(/Chưa xác định được kết quả/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Chọn lại ghế' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Thanh toán/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('active-hold')).toHaveTextContent(defaultHoldId);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
  it('allows reselecting seats after an explicit late HOLD_EXPIRED', async () => {
    let fail;
    startHold(1000, {
      member: true,
      onConfirm: () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    });
    fireEvent.click(button(/^Tiếp tục/));
    fireEvent.click(button(/^Thanh toán/));
    advance(1000);
    await act(async () => fail({ status: 409, code: 'HOLD_EXPIRED' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Đã hết thời gian giữ ghế');
    expect(screen.getByTestId('active-hold')).toBeEmptyDOMElement();
    expect(screen.getByRole('link', { name: 'Chọn lại ghế' })).toBeVisible();
  });
  it('returns to combos with the previous selection after expiry and a new hold', () => {
    const { replace } = startHold(1000);
    fireEvent.click(button('Tăng số lượng Solo'));
    fireEvent.click(button('Tiếp tục'));
    fireEvent.change(input(/Họ và tên/), { target: { value: guest.fullName } });
    advance(1000);
    replace(showId, 60000);
    expect(button('Tiếp tục')).toBeEnabled();
    expect(screen.getByText('140.000 ₫')).toBeVisible();
    fireEvent.click(button('Tiếp tục'));
    expect(input(/Họ và tên/)).toHaveValue(guest.fullName);
  });
  it('waits for an in-flight booking and never treats a late 201 as expiry or payment success', async () => {
    let finish;
    startHold(1000, {
      member: true,
      onConfirm: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    fireEvent.click(button(/^Tiếp tục/));
    fireEvent.click(button(/^Thanh toán/));
    advance(1000);
    expect(screen.getByText('Đang chờ kết quả đặt vé…')).toBeVisible();
    expect(button(/Đang xử lý/)).toBeDisabled();
    await act(async () => finish({ data: { bookingId: 'order', paymentUrl: null } }));
    expect(screen.getByText('Đã tạo đơn vé. Đang chờ thanh toán.')).toBeVisible();
    expect(screen.queryByText(/Đã hết thời gian/)).not.toBeInTheDocument();
    expect(screen.getByTestId('active-hold')).toBeEmptyDOMElement();
  });
});
