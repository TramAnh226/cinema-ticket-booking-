import { useEffect } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOKING_STATUSES, ROLES } from '@cinema/shared';
import { toast } from 'sonner';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { validatePaymentUrl } from '@/components/booking/bookingStatus';
import { TicketQrCode } from '@/components/booking/TicketQrCode';
import LookupPage from '@/pages/LookupPage';
import { apiFetch } from '@/lib/apiClient';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  refreshAccessToken: vi.fn(),
  registerAuthHandlers: vi.fn(),
  setInMemoryAccessToken: vi.fn(),
}));

const BOOKING_ID = '22222222-2222-4222-8222-222222222222';

function makeBookingDetail(overrides = {}) {
  return {
    bookingId: BOOKING_ID,
    bookingCode: 'K7M4Q9XT2P',
    status: BOOKING_STATUSES.CONFIRMED,
    seatSubtotal: 180000,
    comboSubtotal: 65000,
    totalAmount: 245000,
    paymentUrl: null,
    paymentExpiresAt: null,
    expiresAt: '2026-12-20T10:15:00.000Z',
    cancelledAt: null,
    checkedInAt: null,
    createdAt: '2026-12-20T10:00:00.000Z',
    canCancel: true,
    cancelPolicyReason: null,
    qrPayload: 'K7M4Q9XT2P',
    showtime: {
      id: '11111111-1111-4111-8111-111111111111',
      movieId: '33333333-3333-4333-8333-333333333333',
      movieTitle: 'Lật Mặt 8',
      posterUrl: null,
      cinemaId: '44444444-4444-4444-8444-444444444444',
      cinemaName: 'CineVN Quận 1',
      cinemaAddress: '123 Lê Lợi, Q1, TP.HCM',
      screenId: '55555555-5555-4555-8555-555555555555',
      screenName: 'Phòng 1',
      startsAt: '2026-12-24T12:00:00.000Z',
      endsAt: '2026-12-24T14:00:00.000Z',
      format: '2D',
    },
    customer: {
      fullName: 'Kh*** D***',
      email: 'gu***@example.com',
      phone: '090***6543',
    },
    seats: [
      {
        id: '66666666-6666-4666-8666-666666666661',
        rowLabel: 'A',
        colNumber: 1,
        seatType: 'normal',
        seatPrice: 80000,
      },
      {
        id: '66666666-6666-4666-8666-666666666662',
        rowLabel: 'A',
        colNumber: 2,
        seatType: 'vip',
        seatPrice: 100000,
      },
    ],
    combos: [
      {
        comboId: '77777777-7777-4777-8777-777777777771',
        name: 'Combo Solo',
        quantity: 1,
        unitPrice: 65000,
      },
    ],
    ...overrides,
  };
}

function SessionSetter({ user, children }) {
  const { user: authUser, setSession } = useAuth();
  useEffect(() => {
    if (user) {
      setSession(user, 'fake-customer-jwt');
    }
  }, [user, setSession]);
  if (user && !authUser) return null;
  return children;
}

function renderLookup({ initialEntry = '/lookup', user = null, onRedirectToPayment } = {}) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider skipInitialRefresh>
        <SessionSetter user={user}>
          <Routes>
            <Route
              path="/lookup"
              element={<LookupPage onRedirectToPayment={onRedirectToPayment} />}
            />
          </Routes>
        </SessionSetter>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('LookupPage (/lookup)', () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it('validates guest inputs, looks up booking with masked PII + QR, and cancels booking via AlertDialog', async () => {
    const user = userEvent.setup();
    const confirmedBooking = makeBookingDetail();
    const cancelledBooking = makeBookingDetail({
      status: BOOKING_STATUSES.CANCELLED,
      canCancel: false,
      qrPayload: null,
      cancelledAt: '2026-12-20T10:30:00.000Z',
    });

    apiFetch
      .mockResolvedValueOnce({ data: confirmedBooking })
      .mockResolvedValueOnce({ data: cancelledBooking });

    renderLookup({ initialEntry: '/lookup?bookingCode=k7m4q9xt2p' });

    // Pre-filled booking code from URL query & guest prompt shown without auto-calling API
    expect(screen.getByLabelText('Mã đặt chỗ')).toHaveValue('K7M4Q9XT2P');
    expect(screen.getByRole('status')).toHaveTextContent('Mã đặt chỗ K7M4Q9XT2P đã được điền sẵn');
    expect(apiFetch).not.toHaveBeenCalled();

    // Submit without contact -> client validation error
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));
    expect(
      await screen.findByText('Vui lòng nhập email hoặc số điện thoại dùng khi đặt vé'),
    ).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();

    const contactInput = screen.getByLabelText(/Email hoặc Số điện thoại/);
    await user.click(contactInput);
    await user.paste('a'.repeat(256));
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));
    expect(await screen.findByText('Email hoặc số điện thoại tối đa 255 ký tự')).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
    await user.clear(contactInput);

    // Fill contact & submit
    await user.type(screen.getByLabelText(/Email hoặc Số điện thoại/), 'guest@example.com');
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));

    expect(await screen.findByText('Lật Mặt 8')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith('/bookings/lookup', {
      method: 'POST',
      body: JSON.stringify({ bookingCode: 'K7M4Q9XT2P', contact: 'guest@example.com' }),
      signal: expect.any(AbortSignal),
    });

    // Masked PII notice & scannable SVG QR rendered
    expect(screen.getByText('gu***@example.com')).toBeInTheDocument();
    expect(screen.getByText(/Thông tin cá nhân được che một phần/)).toBeInTheDocument();
    const qrImg = await screen.findByAltText('Mã QR vé K7M4Q9XT2P');
    expect(qrImg.getAttribute('src')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);

    const summary = screen.getByText('Tổng cộng').closest('dl');
    expect(summary).not.toBeNull();
    expect(Array.from(summary.children, (row) => row.firstElementChild?.textContent)).toEqual([
      'Tiền ghế', 'Bắp nước', 'Tổng cộng',
    ]);
    for (const row of summary.children) {
      expect(row.tagName).toBe('DIV');
      expect(Array.from(row.children, (item) => item.tagName)).toEqual(['DT', 'DD']);
    }
    expect(summary.lastElementChild.querySelector('dd')).toHaveTextContent(/245\.000\s*₫/);

    // Open cancel AlertDialog and confirm
    await user.click(screen.getByRole('button', { name: 'Hủy vé' }));
    expect(
      await screen.findByText('Xác nhận hủy đơn đặt vé K7M4Q9XT2P?'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Lý do hủy vé/), 'Bận đột xuất');
    await user.click(screen.getByRole('button', { name: 'Xác nhận hủy vé' }));

    await waitFor(() => {
      expect(screen.getByText('Đơn đặt vé này đã bị hủy')).toBeInTheDocument();
    });
    expect(apiFetch).toHaveBeenLastCalledWith(`/bookings/${BOOKING_ID}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ contact: 'guest@example.com', reason: 'Bận đột xuất' }),
    });
    expect(screen.queryByAltText('Mã QR vé K7M4Q9XT2P')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy vé' })).not.toBeInTheDocument();
  });

  it('auto-looks up signed-in customer booking from query param and allows retrying payment when pending_payment', async () => {
    const user = userEvent.setup();
    const redirectSpy = vi.fn();
    const pendingBooking = makeBookingDetail({
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      canCancel: false,
      qrPayload: null,
      customer: {
        fullName: 'Nguyễn An',
        email: 'an@example.com',
        phone: '0901112223',
      },
    });

    apiFetch
      .mockResolvedValueOnce({ data: pendingBooking })
      .mockResolvedValueOnce({
        data: {
          bookingId: BOOKING_ID,
          paymentUrl: 'http://localhost:4001/pay/session-2',
          paymentExpiresAt: '2026-12-20T10:15:00.000Z',
        },
      });

    renderLookup({
      initialEntry: '/lookup?bookingCode=K7M4Q9XT2P',
      user: { id: 'cust-1', email: 'an@example.com', role: ROLES.CUSTOMER },
      onRedirectToPayment: redirectSpy,
    });

    // V22 contract: pending_payment must show "Đang chờ xác nhận thanh toán"
    expect(await screen.findByText('Đang chờ xác nhận thanh toán')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith('/bookings/lookup', {
      method: 'POST',
      body: JSON.stringify({ bookingCode: 'K7M4Q9XT2P' }),
      signal: expect.any(AbortSignal),
    });
    expect(screen.queryByAltText('Mã QR vé K7M4Q9XT2P')).not.toBeInTheDocument();

    // Retry / continue payment calls POST /bookings/:id/payment-sessions without body
    await user.click(screen.getByRole('button', { name: 'Tiếp tục thanh toán' }));
    await waitFor(() => {
      expect(redirectSpy).toHaveBeenCalledWith('http://localhost:4001/pay/session-2');
    });
    expect(apiFetch).toHaveBeenLastCalledWith(`/bookings/${BOOKING_ID}/payment-sessions`, {
      method: 'POST',
    });
  });

  it('shows clear Vietnamese error messages on 404 BOOKING_NOT_FOUND and 429 RATE_LIMITED with retryAfter', async () => {
    const user = userEvent.setup();
    const notFoundErr = Object.assign(new Error('Not found'), {
      status: 404,
      code: 'BOOKING_NOT_FOUND',
    });
    const rateLimitErr = Object.assign(new Error('Too many requests'), {
      status: 429,
      code: 'RATE_LIMITED',
      retryAfter: 45,
    });

    apiFetch.mockRejectedValueOnce(notFoundErr).mockRejectedValueOnce(rateLimitErr);

    renderLookup();

    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'ABCD1234');
    await user.type(screen.getByLabelText(/Email hoặc Số điện thoại/), 'wrong@example.com');
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ hoặc thông tin liên hệ.',
    );

    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bạn thao tác quá nhanh. Vui lòng thử lại sau 45 giây.',
    );
  });

  it('does not trigger a duplicate auto-lookup or wipe result when a signed-in customer looks up a guest booking', async () => {
    const user = userEvent.setup();
    const guestBooking = makeBookingDetail({
      bookingCode: 'GUEST9999',
      showtime: {
        ...makeBookingDetail().showtime,
        movieTitle: 'Đơn Khách Vãng Lai',
      },
    });

    apiFetch.mockImplementation(async (path, options) => {
      if (path === '/bookings/lookup') {
        const body = JSON.parse(options.body);
        if (body.bookingCode === 'GUEST9999' && body.contact === 'guest@example.com') {
          return { data: guestBooking };
        }
        throw Object.assign(new Error('Not found'), {
          status: 404,
          code: 'BOOKING_NOT_FOUND',
        });
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    renderLookup({
      initialEntry: '/lookup',
      user: { id: 'cust-1', email: 'an@example.com', role: ROLES.CUSTOMER },
    });

    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'GUEST9999');
    await user.type(screen.getByLabelText(/Email hoặc Số điện thoại/), 'guest@example.com');
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));

    expect(await screen.findByText('Đơn Khách Vãng Lai')).toBeInTheDocument();
    // Đợi thêm một tick để chắc chắn effect sau setSearchParams không gọi lookup lần 2.
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText('Đơn Khách Vãng Lai')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('blocks unsafe or malformed paymentUrl schemes and shows a safe error message', async () => {
    const user = userEvent.setup();
    const redirectSpy = vi.fn();
    const pendingBooking = makeBookingDetail({
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      canCancel: false,
      qrPayload: null,
    });

    apiFetch
      .mockResolvedValueOnce({ data: pendingBooking })
      .mockResolvedValueOnce({
        data: {
          bookingId: BOOKING_ID,
          paymentUrl: 'javascript:alert(1)',
          paymentExpiresAt: '2026-12-20T10:15:00.000Z',
        },
      })
      .mockResolvedValueOnce({
        data: {
          bookingId: BOOKING_ID,
          paymentUrl: 'https://evil.example.com/pay/open-redirect',
          paymentExpiresAt: '2026-12-20T10:15:00.000Z',
        },
      });

    renderLookup({
      initialEntry: '/lookup?bookingCode=K7M4Q9XT2P',
      user: { id: 'cust-1', email: 'an@example.com', role: ROLES.CUSTOMER },
      onRedirectToPayment: redirectSpy,
    });

    expect(await screen.findByText('Đang chờ xác nhận thanh toán')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tiếp tục thanh toán' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Đường dẫn thanh toán không hợp lệ hoặc không an toàn. Vui lòng thử lại.',
    );
    expect(redirectSpy).not.toHaveBeenCalled();

    // Chặn open redirect sang origin HTTPS không thuộc trusted payment origin
    await user.click(screen.getByRole('button', { name: 'Tiếp tục thanh toán' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Đường dẫn thanh toán không hợp lệ hoặc không an toàn. Vui lòng thử lại.',
    );
    expect(redirectSpy).not.toHaveBeenCalled();

    // Kiểm tra helper validatePaymentUrl: fail-closed khi thiếu origin, chỉ cho phép HTTP local dev, chặn origin lạ & URL chứa credentials
    expect(
      validatePaymentUrl('https://pay.cinevn.vn/pay/1', {
        allowedOrigin: 'https://pay.cinevn.vn',
        allowLocalHttp: false,
      }).valid,
    ).toBe(true);
    expect(
      validatePaymentUrl('http://localhost:4001/pay/1', {
        allowedOrigin: 'http://localhost:4001',
        allowLocalHttp: true,
      }).valid,
    ).toBe(true);
    expect(
      validatePaymentUrl('http://localhost:4001/pay/1', {
        allowedOrigin: 'http://localhost:4001',
        allowLocalHttp: false,
      }),
    ).toMatchObject({
      valid: false,
      reason: 'INVALID_ALLOWED_ORIGIN',
    });
    expect(
      validatePaymentUrl('http://pay.cinevn.vn/pay/1', {
        allowedOrigin: 'http://pay.cinevn.vn',
        allowLocalHttp: true,
      }),
    ).toMatchObject({
      valid: false,
      reason: 'INVALID_ALLOWED_ORIGIN',
    });
    expect(
      validatePaymentUrl('https://evil.example/pay/1', {
        allowedOrigin: 'https://pay.cinevn.vn',
        allowLocalHttp: false,
      }),
    ).toMatchObject({
      valid: false,
      reason: 'ORIGIN_MISMATCH',
    });
    expect(
      validatePaymentUrl('https://pay.cinevn.vn/pay/1', {
        allowedOrigin: '',
        allowLocalHttp: false,
      }),
    ).toMatchObject({
      valid: false,
      reason: 'MISSING_ALLOWED_ORIGIN',
    });
    expect(
      validatePaymentUrl('https://user:pass@pay.cinevn.vn/pay/1', {
        allowedOrigin: 'https://pay.cinevn.vn',
        allowLocalHttp: false,
      }),
    ).toMatchObject({
      valid: false,
      reason: 'INVALID_URL',
    });
    expect(
      validatePaymentUrl('data:text/html,<script>alert(1)</script>', {
        allowedOrigin: 'https://pay.cinevn.vn',
      }),
    ).toMatchObject({
      valid: false,
      reason: 'INVALID_PROTOCOL',
    });
    expect(
      validatePaymentUrl('not a valid url', {
        allowedOrigin: 'https://pay.cinevn.vn',
      }),
    ).toMatchObject({
      valid: false,
      reason: 'INVALID_URL',
    });
  });
});

describe('TicketQrCode clipboard handling', () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
  });

  it('shows error and does not mark copied when navigator.clipboard.writeText is unavailable', async () => {
    const user = userEvent.setup();
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });

    try {
      render(<TicketQrCode payload="K7M4Q9XT2P" bookingCode="K7M4Q9XT2P" />);
      const copyBtn = screen.getByRole('button', { name: 'Sao chép mã đặt chỗ' });
      await user.click(copyBtn);

      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledTimes(1);
      expect(copyBtn).toHaveTextContent('Sao chép');
      expect(copyBtn).not.toHaveTextContent('Đã chép');
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        delete navigator.clipboard;
      }
    }
  });

  it('only marks copied after writeText resolves and handles writeText rejection safely', async () => {
    const user = userEvent.setup();
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error('Permission denied'))
      .mockResolvedValueOnce(undefined);

    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    try {
      render(<TicketQrCode payload="K7M4Q9XT2P" bookingCode="K7M4Q9XT2P" />);
      const copyBtn = screen.getByRole('button', { name: 'Sao chép mã đặt chỗ' });

      // Lần 1: writeText reject -> không báo thành công, gọi toast.error
      await user.click(copyBtn);
      expect(writeText).toHaveBeenCalledWith('K7M4Q9XT2P');
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('Không thể sao chép mã đặt chỗ');
      expect(copyBtn).toHaveTextContent('Sao chép');

      // Lần 2: writeText resolve -> cập nhật trạng thái và gọi toast.success
      await user.click(copyBtn);
      await waitFor(() => {
        expect(copyBtn).toHaveTextContent('Đã chép');
      });
      expect(toast.success).toHaveBeenCalledWith('Đã sao chép mã đặt chỗ');
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        delete navigator.clipboard;
      }
    }
  });

  it('disables copy button and ignores duplicate clicks while writeText is pending', async () => {
    const user = userEvent.setup();
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

    let resolveCopy;
    const writeText = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveCopy = resolve;
        }),
    );

    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    try {
      render(<TicketQrCode payload="K7M4Q9XT2P" bookingCode="K7M4Q9XT2P" />);
      const copyBtn = screen.getByRole('button', { name: 'Sao chép mã đặt chỗ' });

      await user.click(copyBtn);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(copyBtn).toBeDisabled();
      expect(copyBtn).toHaveTextContent('Đang chép...');
      expect(toast.success).not.toHaveBeenCalled();

      // Nhấn lặp trong lúc writeText chưa hoàn tất không được gọi lại writeText
      await user.click(copyBtn);
      expect(writeText).toHaveBeenCalledTimes(1);

      resolveCopy();
      await waitFor(() => {
        expect(copyBtn).toBeEnabled();
        expect(copyBtn).toHaveTextContent('Đã chép');
      });
      expect(toast.success).toHaveBeenCalledTimes(1);
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        delete navigator.clipboard;
      }
    }
  });

  it('resets copy state, timer, and ignores stale clipboard completion when bookingCode changes', async () => {
    const user = userEvent.setup();
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

    let resolveFirstCopy;
    const writeText = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstCopy = resolve;
          }),
      )
      .mockResolvedValueOnce(undefined);

    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    try {
      const { rerender } = render(<TicketQrCode payload="ORDERAAA1" bookingCode="ORDERAAA1" />);
      const copyBtn = screen.getByRole('button', { name: 'Sao chép mã đặt chỗ' });

      await user.click(copyBtn);
      expect(copyBtn).toBeDisabled();
      expect(copyBtn).toHaveTextContent('Đang chép...');

      // Đổi sang đơn khác khi promise cũ còn đang chạy -> UI reset ngay và cho phép copy đơn mới
      rerender(<TicketQrCode payload="ORDERBBB2" bookingCode="ORDERBBB2" />);
      expect(copyBtn).toBeEnabled();
      expect(copyBtn).toHaveTextContent('Sao chép');

      // Promise của đơn cũ hoàn tất trễ -> KHÔNG được đánh dấu đơn mới là Đã chép hay bắn toast
      resolveFirstCopy();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(copyBtn).toHaveTextContent('Sao chép');
      expect(toast.success).not.toHaveBeenCalled();

      // Copy đơn mới vẫn hoạt động bình thường
      await user.click(copyBtn);
      await waitFor(() => {
        expect(copyBtn).toHaveTextContent('Đã chép');
      });
      expect(writeText).toHaveBeenNthCalledWith(2, 'ORDERBBB2');
      expect(toast.success).toHaveBeenCalledTimes(1);
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        delete navigator.clipboard;
      }
    }
  });
});

describe('LookupPage non-customer auth omission and stale request protection', () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it('omits Authorization for signed-in Staff/Admin on lookup, payment-sessions and cancel', async () => {
    const user = userEvent.setup();
    const redirectSpy = vi.fn();
    const pendingGuestBooking = makeBookingDetail({
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      canCancel: true,
      qrPayload: null,
    });

    apiFetch
      .mockResolvedValueOnce({ data: pendingGuestBooking })
      .mockResolvedValueOnce({
        data: {
          bookingId: BOOKING_ID,
          paymentUrl: 'http://localhost:4001/pay/staff-assisted',
          paymentExpiresAt: '2026-12-20T10:15:00.000Z',
        },
      });

    renderLookup({
      initialEntry: '/lookup',
      user: { id: 'staff-1', email: 'staff@cinevn.local', role: ROLES.STAFF },
      onRedirectToPayment: redirectSpy,
    });

    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'K7M4Q9XT2P');
    await user.type(screen.getByLabelText(/Email hoặc Số điện thoại/), 'guest@example.com');
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));

    expect(await screen.findByText('Lật Mặt 8')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenNthCalledWith(1, '/bookings/lookup', {
      method: 'POST',
      body: JSON.stringify({ bookingCode: 'K7M4Q9XT2P', contact: 'guest@example.com' }),
      signal: expect.any(AbortSignal),
      omitAuth: true,
    });

    await user.click(screen.getByRole('button', { name: 'Tiếp tục thanh toán' }));
    await waitFor(() => {
      expect(redirectSpy).toHaveBeenCalledWith('http://localhost:4001/pay/staff-assisted');
    });
    expect(apiFetch).toHaveBeenNthCalledWith(2, `/bookings/${BOOKING_ID}/payment-sessions`, {
      method: 'POST',
      body: JSON.stringify({ contact: 'guest@example.com' }),
      omitAuth: true,
    });
  });

  it('aborts earlier lookup request and ignores stale response when overlapping lookups resolve out of order', async () => {
    const user = userEvent.setup();
    let resolveSlowFirst;
    let firstSignal;
    const firstBooking = makeBookingDetail({
      bookingCode: 'FIRST1111',
      showtime: { ...makeBookingDetail().showtime, movieTitle: 'Phim Cũ Trả Trễ' },
    });
    const secondBooking = makeBookingDetail({
      bookingCode: 'SECOND222',
      showtime: { ...makeBookingDetail().showtime, movieTitle: 'Phim Mới Nhất' },
    });

    apiFetch
      .mockImplementationOnce((_path, options) => {
        firstSignal = options.signal;
        return new Promise((resolve) => {
          resolveSlowFirst = () => resolve({ data: firstBooking });
        });
      })
      .mockResolvedValueOnce({ data: secondBooking });

    renderLookup({
      initialEntry: '/lookup?bookingCode=FIRST1111',
      user: { id: 'cust-1', email: 'an@example.com', role: ROLES.CUSTOMER },
    });

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledTimes(1);
    });
    expect(firstSignal.aborted).toBe(false);

    // Trong lúc auto-lookup FIRST1111 còn pending, người dùng tra mã mới SECOND222
    const codeInput = screen.getByLabelText('Mã đặt chỗ');
    await user.clear(codeInput);
    await user.type(codeInput, 'SECOND222');
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));

    expect(await screen.findByText('Phim Mới Nhất')).toBeInTheDocument();
    expect(firstSignal.aborted).toBe(true);

    // Dù response của FIRST1111 có resolve sau vẫn KHÔNG được ghi đè Phim Mới Nhất
    resolveSlowFirst();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(screen.getByText('Phim Mới Nhất')).toBeInTheDocument();
    expect(screen.queryByText('Phim Cũ Trả Trễ')).not.toBeInTheDocument();
  });

  it('hides cancel button and shows notice for pending_payment bookings with an active payment session', async () => {
    const user = userEvent.setup();
    const pendingWithSession = makeBookingDetail({
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      paymentUrl: 'http://localhost:4001/pay/active-session',
      paymentExpiresAt: '2026-12-20T10:15:00.000Z',
      canCancel: true, // Kiểm tra luôn lớp phòng vệ phía UI ngay cả khi payload chưa tắt canCancel
      cancelPolicyReason: null,
      qrPayload: null,
    });
    const pendingWithoutSession = makeBookingDetail({
      bookingCode: 'RETRY99999',
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      paymentUrl: null,
      paymentExpiresAt: null,
      canCancel: true,
      cancelPolicyReason: null,
      qrPayload: null,
    });

    apiFetch
      .mockResolvedValueOnce({ data: pendingWithSession })
      .mockResolvedValueOnce({ data: pendingWithoutSession });

    renderLookup({
      initialEntry: '/lookup?bookingCode=K7M4Q9XT2P',
      user: { id: 'cust-1', email: 'an@example.com', role: ROLES.CUSTOMER },
    });

    expect(await screen.findByText('Lật Mặt 8')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hủy vé/i })).not.toBeInTheDocument();
    expect(screen.getByText(/phiên thanh toán đang chờ xử lý/i)).toBeInTheDocument();

    // Đơn pending_payment không còn paymentUrl (ví dụ sau khi phiên thất bại) vẫn hiển thị nút Hủy vé.
    const codeInput = screen.getByLabelText('Mã đặt chỗ');
    await user.clear(codeInput);
    await user.type(codeInput, 'RETRY99999');
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));

    expect(await screen.findByRole('button', { name: /Hủy vé/i })).toBeInTheDocument();
  });

  it('clears displayed booking and activeQuery immediately when customer logs out or switches account', async () => {
    const user = userEvent.setup();
    const customerABooking = makeBookingDetail({
      bookingCode: 'CUSTA12345',
      showtime: { ...makeBookingDetail().showtime, movieTitle: 'Vé Riêng Khách A' },
      customer: {
        fullName: 'Khách A',
        email: 'a@example.com',
        phone: '0901000001',
      },
    });
    apiFetch.mockResolvedValueOnce({ data: customerABooking });

    function MountedSessionHarness({ children }) {
      const { clearSession, setSession } = useAuth();
      useEffect(() => {
        setSession({ id: 'cust-1', email: 'a@example.com', role: ROLES.CUSTOMER }, 'jwt-a');
      }, [setSession]);
      return (
        <div>
          <button type="button" onClick={() => clearSession()}>
            Đăng xuất phiên
          </button>
          <button
            type="button"
            onClick={() =>
              setSession({ id: 'cust-2', email: 'b@example.com', role: ROLES.CUSTOMER }, 'jwt-b')
            }
          >
            Đổi sang Khách B
          </button>
          {children}
        </div>
      );
    }

    render(
      <MemoryRouter initialEntries={['/lookup']}>
        <AuthProvider skipInitialRefresh>
          <MountedSessionHarness>
            <Routes>
              <Route path="/lookup" element={<LookupPage />} />
            </Routes>
          </MountedSessionHarness>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Bạn đang đăng nhập tài khoản khách hàng/),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'CUSTA12345');
    await user.click(screen.getByRole('button', { name: 'Tra cứu vé' }));

    expect(await screen.findByText('Vé Riêng Khách A')).toBeInTheDocument();
    expect(await screen.findByAltText('Mã QR vé CUSTA12345')).toBeInTheDocument();

    // Đăng xuất trong khi LookupPage vẫn đang mount -> xóa ngay booking & QR khỏi giao diện
    await user.click(screen.getByRole('button', { name: 'Đăng xuất phiên' }));
    expect(
      await screen.findByText(/Khách vãng lai cần nhập mã đặt chỗ/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Vé Riêng Khách A')).not.toBeInTheDocument();
    expect(screen.queryByAltText('Mã QR vé CUSTA12345')).not.toBeInTheDocument();

    // Đổi sang Khách B cũng không để lộ lại kết quả của Khách A
    await user.click(screen.getByRole('button', { name: 'Đổi sang Khách B' }));
    expect(
      await screen.findByText(/Bạn đang đăng nhập tài khoản khách hàng/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Vé Riêng Khách A')).not.toBeInTheDocument();
  });
});
