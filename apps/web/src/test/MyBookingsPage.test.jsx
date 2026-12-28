import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOKING_STATUSES, ROLES } from '@cinema/shared';
import RequireCustomer from '@/components/auth/RequireCustomer';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { RootLayout } from '@/layouts/RootLayout';
import BookingDetailPage from '@/pages/BookingDetailPage';
import MyBookingsPage from '@/pages/MyBookingsPage';
import { router } from '@/router';
import { apiFetch } from '@/lib/apiClient';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  refreshAccessToken: vi.fn(),
  registerAuthHandlers: vi.fn(),
  setInMemoryAccessToken: vi.fn(),
}));

const BOOKING_ID_1 = '22222222-2222-4222-8222-222222222221';
const BOOKING_ID_2 = '22222222-2222-4222-8222-222222222222';

const historyItem1 = {
  bookingId: BOOKING_ID_1,
  bookingCode: 'K7M4Q9XT2P',
  status: BOOKING_STATUSES.CONFIRMED,
  totalAmount: 245000,
  createdAt: '2026-12-20T10:00:00.000Z',
  expiresAt: '2026-12-20T10:15:00.000Z',
  canCancel: true,
  seatCount: 2,
  seatLabels: ['A1', 'A2'],
  showtime: {
    id: '11111111-1111-4111-8111-111111111111',
    movieTitle: 'Lật Mặt 8',
    posterUrl: null,
    cinemaName: 'CineVN Quận 1',
    screenName: 'Phòng 1',
    startsAt: '2026-12-24T12:00:00.000Z',
    format: '2D',
  },
};

const detail1 = {
  bookingId: BOOKING_ID_1,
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
    cinemaAddress: '123 Lê Lợi, Q1',
    screenId: '55555555-5555-4555-8555-555555555555',
    screenName: 'Phòng 1',
    startsAt: '2026-12-24T12:00:00.000Z',
    endsAt: '2026-12-24T14:00:00.000Z',
    format: '2D',
  },
  customer: {
    fullName: 'Nguyễn An',
    email: 'an@example.com',
    phone: '0901112223',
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
  combos: [],
};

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

function renderApp(ui, { initialEntries = ['/my-bookings'], user = null } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <AuthProvider skipInitialRefresh>
          <SessionSetter user={user}>{ui}</SessionSetter>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RequireCustomer, MyBookingsPage & BookingDetailPage', () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it('redirects unauthenticated visitors to /login and blocks non-customer roles', async () => {
    const view1 = renderApp(
      <Routes>
        <Route path="/login" element={<div>Trang đăng nhập</div>} />
        <Route
          path="/my-bookings"
          element={
            <RequireCustomer>
              <div>Danh sách vé</div>
            </RequireCustomer>
          }
        />
      </Routes>,
    );
    expect(await screen.findByText('Trang đăng nhập')).toBeInTheDocument();
    view1.unmount();

    renderApp(
      <Routes>
        <Route
          path="/my-bookings"
          element={
            <RequireCustomer>
              <div>Danh sách vé</div>
            </RequireCustomer>
          }
        />
      </Routes>,
      { user: { id: 'staff-1', email: 'staff@cinevn.local', role: ROLES.STAFF } },
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Trang lịch sử đặt vé chỉ dành cho tài khoản khách hàng.',
    );
    expect(screen.queryByText('Danh sách vé')).not.toBeInTheDocument();
  });

  it('lists customer bookings, filters by status, paginates, and opens quick-view QR ticket dialog', async () => {
    const user = userEvent.setup();
    apiFetch.mockImplementation(async (path) => {
      if (path === '/bookings/me?page=1&pageSize=10') {
        return {
          data: [historyItem1],
          pagination: { page: 1, pageSize: 10, total: 12, totalPages: 2 },
        };
      }
      if (path === '/bookings/me?page=2&pageSize=10') {
        return {
          data: [
            {
              ...historyItem1,
              bookingId: BOOKING_ID_2,
              bookingCode: 'PAGE2CODE1',
              status: BOOKING_STATUSES.EXPIRED,
            },
          ],
          pagination: { page: 2, pageSize: 10, total: 12, totalPages: 2 },
        };
      }
      if (path === '/bookings/me?page=1&pageSize=10&status=confirmed') {
        return {
          data: [historyItem1],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        };
      }
      if (path === `/bookings/${BOOKING_ID_1}`) {
        return { data: detail1 };
      }
      return { data: [] };
    });

    renderApp(
      <Routes>
        <Route
          path="/my-bookings"
          element={
            <RequireCustomer>
              <MyBookingsPage />
            </RequireCustomer>
          }
        />
      </Routes>,
      { user: { id: 'cust-1', email: 'an@example.com', role: ROLES.CUSTOMER } },
    );

    expect(await screen.findByText('Lật Mặt 8')).toBeInTheDocument();
    expect(screen.getByText('A1, A2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chi tiết' })).toHaveAttribute(
      'href',
      `/my-bookings/${BOOKING_ID_1}`,
    );

    // Pagination -> page 2
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(await screen.findByText('PAGE2CODE1')).toBeInTheDocument();

    // Filter by status -> resets to page 1 with status=confirmed
    await user.click(screen.getByRole('button', { name: 'Đã xác nhận' }));
    expect(await screen.findByText('K7M4Q9XT2P')).toBeInTheDocument();

    // Open quick-view QR dialog
    await user.click(screen.getByRole('button', { name: 'Xem vé & QR' }));
    expect(await screen.findByText('Chi tiết vé điện tử')).toBeInTheDocument();
    const qrImg = await screen.findByAltText('Mã QR vé K7M4Q9XT2P');
    expect(qrImg.getAttribute('src')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(screen.getByRole('link', { name: /Mở ở trang chi tiết riêng/ })).toHaveAttribute(
      'href',
      `/my-bookings/${BOOKING_ID_1}`,
    );
  });

  it('renders standalone /my-bookings/:id detail page with QR and handles non-cancellable policy reason', async () => {
    apiFetch.mockResolvedValueOnce({
      data: {
        ...detail1,
        canCancel: false,
        cancelPolicyReason: 'Chỉ được hủy vé trước giờ chiếu tối thiểu 2 giờ.',
      },
    });

    renderApp(
      <Routes>
        <Route
          path="/my-bookings/:id"
          element={
            <RequireCustomer>
              <BookingDetailPage />
            </RequireCustomer>
          }
        />
      </Routes>,
      {
        initialEntries: [`/my-bookings/${BOOKING_ID_1}`],
        user: { id: 'cust-1', email: 'an@example.com', role: ROLES.CUSTOMER },
      },
    );

    expect(await screen.findByText('Lật Mặt 8')).toBeInTheDocument();
    expect(await screen.findByAltText('Mã QR vé K7M4Q9XT2P')).toBeInTheDocument();
    const summary = screen.getByText('Tổng cộng').closest('dl');
    expect(summary).not.toBeNull();
    expect(Array.from(summary.children, (row) => row.firstElementChild?.textContent)).toEqual([
      'Tiền ghế', 'Bắp nước', 'Tổng cộng',
    ]);
    expect(summary.lastElementChild.querySelector('dd')).toHaveTextContent(/245\.000\s*₫/);
    expect(
      screen.getByText('Chỉ được hủy vé trước giờ chiếu tối thiểu 2 giờ.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy vé' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quay lại lịch sử đặt vé' })).toHaveAttribute(
      'href',
      '/my-bookings',
    );
  });

  it('registers /my-bookings and /my-bookings/:id in router.jsx and shows "Vé của tôi" in RootLayout for customers', async () => {
    const rootRoute = router.routes.find((r) => r.path === '/');
    const paths = rootRoute?.children?.map((r) => r.path);
    expect(paths).toContain('lookup');
    expect(paths).toContain('my-bookings');
    expect(paths).toContain('my-bookings/:id');

    renderApp(
      <ThemeProvider>
        <Routes>
          <Route path="/" element={<RootLayout />}>
            <Route index element={<div>Trang chủ</div>} />
          </Route>
        </Routes>
      </ThemeProvider>,
      {
        initialEntries: ['/'],
        user: { id: 'cust-1', email: 'an@example.com', role: ROLES.CUSTOMER },
      },
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Vé của tôi' })).toHaveAttribute(
        'href',
        '/my-bookings',
      );
    });
  });

  it('isolates /my-bookings list and quick-view cache across Customer A -> Customer B and wraps pagination at 360px', async () => {
    const user = userEvent.setup();
    const sharedQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });

    const customerA = { id: 'cust-a', email: 'a@example.com', role: ROLES.CUSTOMER };
    const customerB = { id: 'cust-b', email: 'b@example.com', role: ROLES.CUSTOMER };
    let activeCustomerId = customerA.id;

    apiFetch.mockImplementation(async (path) => {
      if (path === '/bookings/me?page=1&pageSize=10') {
        if (activeCustomerId === customerA.id) {
          return {
            data: [
              {
                ...historyItem1,
                bookingCode: 'ACODE11111',
                showtime: { ...historyItem1.showtime, movieTitle: 'Phim Riêng Của A' },
              },
            ],
            pagination: { page: 1, pageSize: 10, total: 12, totalPages: 2 },
          };
        }
        return {
          data: [
            {
              ...historyItem1,
              bookingId: BOOKING_ID_2,
              bookingCode: 'BCODE22222',
              showtime: { ...historyItem1.showtime, movieTitle: 'Phim Riêng Của B' },
            },
          ],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        };
      }
      if (path === `/bookings/${BOOKING_ID_1}`) {
        return {
          data: {
            ...detail1,
            bookingCode: 'ACODE11111',
            customer: { fullName: 'Khách A', email: 'a@example.com', phone: '0901000001' },
          },
        };
      }
      return { data: [] };
    });

    const switchControl = { trigger: null };
    function SwitchAccountHarness({ onRegister }) {
      const { setSession } = useAuth();
      useEffect(() => {
        onRegister(() => {
          activeCustomerId = customerB.id;
          setSession(customerB, 'fake-jwt-b');
        });
      }, [onRegister, setSession]);
      return null;
    }

    render(
      <QueryClientProvider client={sharedQueryClient}>
        <MemoryRouter initialEntries={['/my-bookings']}>
          <AuthProvider skipInitialRefresh>
            <SessionSetter user={customerA}>
              <SwitchAccountHarness
                onRegister={(fn) => {
                  switchControl.trigger = fn;
                }}
              />
              <Routes>
                <Route
                  path="/my-bookings"
                  element={
                    <RequireCustomer>
                      <MyBookingsPage />
                    </RequireCustomer>
                  }
                />
              </Routes>
            </SessionSetter>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Phim Riêng Của A')).toBeInTheDocument();
    const paginationNav = screen.getByRole('navigation', { name: 'Phân trang lịch sử đặt vé' });
    expect(paginationNav.className).toContain('flex-wrap');

    // Populate detail cache for Customer A
    await user.click(screen.getByRole('button', { name: 'Xem vé & QR' }));
    expect(await screen.findByAltText('Mã QR vé ACODE11111')).toBeInTheDocument();

    // Switch directly to Customer B on the same QueryClient (with staleTime: 30_000) while dialog is open
    act(() => {
      switchControl.trigger();
    });

    expect(await screen.findByText('Phim Riêng Của B')).toBeInTheDocument();
    expect(screen.queryByText('Phim Riêng Của A')).not.toBeInTheDocument();
    expect(screen.queryByAltText('Mã QR vé ACODE11111')).not.toBeInTheDocument();
    expect(
      apiFetch.mock.calls.filter(([path]) => path === '/bookings/me?page=1&pageSize=10'),
    ).toHaveLength(2);
  });

  it('isolates /my-bookings/:id detail cache when switching Customer A -> Customer B on a shared QueryClient', async () => {
    const user = userEvent.setup();
    const sharedQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });

    const customerA = { id: 'cust-a', email: 'a@example.com', role: ROLES.CUSTOMER };
    const customerB = { id: 'cust-b', email: 'b@example.com', role: ROLES.CUSTOMER };
    let activeCustomerId = customerA.id;

    apiFetch.mockImplementation(async (path) => {
      if (path === `/bookings/${BOOKING_ID_1}`) {
        if (activeCustomerId === customerA.id) {
          return {
            data: {
              ...detail1,
              bookingCode: 'SECRETA999',
              customer: { fullName: 'Khách A Bí Mật', email: 'a@example.com', phone: '0901000001' },
            },
          };
        }
        throw Object.assign(new Error('Not found'), { status: 404, code: 'BOOKING_NOT_FOUND' });
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    function SwitchAccountBar() {
      const { setSession } = useAuth();
      return (
        <button
          type="button"
          onClick={() => {
            activeCustomerId = customerB.id;
            setSession(customerB, 'fake-jwt-b');
          }}
        >
          Đổi sang Customer B
        </button>
      );
    }

    render(
      <QueryClientProvider client={sharedQueryClient}>
        <MemoryRouter initialEntries={[`/my-bookings/${BOOKING_ID_1}`]}>
          <AuthProvider skipInitialRefresh>
            <SessionSetter user={customerA}>
              <SwitchAccountBar />
              <Routes>
                <Route
                  path="/my-bookings/:id"
                  element={
                    <RequireCustomer>
                      <BookingDetailPage />
                    </RequireCustomer>
                  }
                />
              </Routes>
            </SessionSetter>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Khách A Bí Mật')).toBeInTheDocument();
    expect(await screen.findByAltText('Mã QR vé SECRETA999')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Đổi sang Customer B' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ hoặc thông tin liên hệ.',
    );
    expect(screen.queryByText('Khách A Bí Mật')).not.toBeInTheDocument();
    expect(screen.queryByAltText('Mã QR vé SECRETA999')).not.toBeInTheDocument();
    expect(
      apiFetch.mock.calls.filter(([path]) => path === `/bookings/${BOOKING_ID_1}`),
    ).toHaveLength(2);
  });
});
