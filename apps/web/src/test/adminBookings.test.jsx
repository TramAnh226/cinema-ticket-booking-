import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOKING_STATUSES, ROLES, SHOWTIME_FORMATS } from '@cinema/shared';
import AdminBookingsPage from '@/pages/admin/AdminBookingsPage';
import { apiFetch } from '@/lib/apiClient';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  refreshAccessToken: vi.fn(),
  registerAuthHandlers: vi.fn(),
  setInMemoryAccessToken: vi.fn(),
}));

const CINEMA_A = { id: '00000000-0000-4000-8000-000000000001', name: 'Cinema Quận 1' };
const CINEMA_B = { id: '00000000-0000-4000-8000-000000000002', name: 'Cinema Thủ Đức' };

const FUTURE_STARTS_AT = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
const PAST_STARTS_AT = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

const BOOKING_CONFIRMED = {
  bookingId: '00000000-0000-4000-8000-000000000901',
  bookingCode: 'K7M4Q9XT2P',
  status: BOOKING_STATUSES.CONFIRMED,
  paymentSessionStatus: 'succeeded',
  totalAmount: 195000,
  createdAt: '2026-12-25T10:00:00.000Z',
  expiresAt: null,
  cancelledAt: null,
  checkedInAt: null,
  seatCount: 2,
  seatLabels: ['A1', 'A2'],
  customer: {
    fullName: 'Nguyễn Văn A',
    email: 'vana@example.com',
    phone: '0901234567',
  },
  showtime: {
    id: '00000000-0000-4000-8000-000000000501',
    movieId: '00000000-0000-4000-8000-000000000101',
    movieTitle: 'Dune: Phần Hai',
    cinemaId: CINEMA_A.id,
    cinemaName: CINEMA_A.name,
    screenId: '00000000-0000-4000-8000-000000000201',
    screenName: 'Phòng 1',
    startsAt: FUTURE_STARTS_AT,
    format: SHOWTIME_FORMATS.TWO_D,
  },
};

const BOOKING_PAST_SHOWTIME = {
  ...BOOKING_CONFIRMED,
  bookingId: '00000000-0000-4000-8000-000000000902',
  bookingCode: 'PASTBOOK01',
  status: BOOKING_STATUSES.CONFIRMED,
  totalAmount: 95000,
  seatLabels: ['B3'],
  seatCount: 1,
  customer: {
    fullName: 'Trần Thị B',
    email: 'thib@example.com',
    phone: '0909998887',
  },
  showtime: {
    ...BOOKING_CONFIRMED.showtime,
    cinemaId: CINEMA_B.id,
    cinemaName: CINEMA_B.name,
    startsAt: PAST_STARTS_AT,
  },
};

const BOOKING_DETAIL = {
  ...BOOKING_CONFIRMED,
  seatSubtotal: 150000,
  comboSubtotal: 45000,
  paymentUrl: 'http://localhost:4001/pay/secret-session',
  qrPayload: 'SECRET-QR-DO-NOT-SHOW',
  seats: [
    {
      id: '00000000-0000-4000-8000-000000000701',
      rowLabel: 'A',
      colNumber: 1,
      seatType: 'normal',
      seatPrice: 75000,
    },
    {
      id: '00000000-0000-4000-8000-000000000702',
      rowLabel: 'A',
      colNumber: 2,
      seatType: 'normal',
      seatPrice: 75000,
    },
  ],
  combos: [
    {
      comboId: '00000000-0000-4000-8000-000000000801',
      name: 'Bắp ngọt lớn',
      quantity: 1,
      unitPrice: 45000,
    },
  ],
};

function SessionSetter({ user, children }) {
  const { user: authUser, setSession } = useAuth();
  useEffect(() => {
    if (user) {
      setSession(user, 'fake-token');
    }
  }, [user, setSession]);
  if (user && !authUser) return null;
  return children;
}

function renderBookingsPage({
  user = { id: 'u-admin', role: ROLES.ADMIN, email: 'admin@cinevn.local', cinemaIds: [] },
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  }),
} = {}) {
  return render(
    <MemoryRouter initialEntries={['/admin/bookings']}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRefresh>
          <SessionSetter user={user}>
            <Routes>
              <Route path="/admin/bookings" element={<AdminBookingsPage />} />
            </Routes>
            <Toaster />
          </SessionSetter>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('AdminBookingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads admin bookings with filters, search, and server pagination', async () => {
    const user = userEvent.setup();
    apiFetch.mockImplementation(async (url) => {
      if (url.startsWith('/cinemas')) {
        return { data: [CINEMA_A, CINEMA_B] };
      }
      if (url.startsWith('/admin/bookings?')) {
        if (url.includes('page=2')) {
          return {
            data: [{ ...BOOKING_CONFIRMED, bookingCode: 'PAGE2CODE1' }],
            pagination: { page: 2, pageSize: 10, total: 11, totalPages: 2 },
          };
        }
        return {
          data: [BOOKING_CONFIRMED, BOOKING_PAST_SHOWTIME],
          pagination: { page: 1, pageSize: 10, total: 11, totalPages: 2 },
        };
      }
      return { data: [] };
    });

    renderBookingsPage();

    expect(await screen.findByText('K7M4Q9XT2P')).toBeInTheDocument();
    expect(screen.getByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(screen.getByText('A1, A2')).toBeInTheDocument();
    expect(screen.getByText('195.000 ₫')).toBeInTheDocument();

    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByRole('button', { name: 'Hủy đơn' })).toBeInTheDocument();
    expect(within(rows[2]).queryByRole('button', { name: 'Hủy đơn' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Trạng thái'), BOOKING_STATUSES.CONFIRMED);
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining(`/admin/bookings?page=1&pageSize=10&status=${BOOKING_STATUSES.CONFIRMED}`),
      );
    });

    await user.type(screen.getByLabelText('Tìm kiếm'), 'K7M4Q9XT2P');
    await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }));
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('q=K7M4Q9XT2P'),
      );
    });

    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(await screen.findByText('PAGE2CODE1')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-27' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-12-20' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ngày bắt đầu không được lớn hơn ngày kết thúc.',
    );
  });

  it('scopes manager cinema filter to assigned cinemaIds and hides cancel actions', async () => {
    apiFetch.mockImplementation(async (url) => {
      if (url.startsWith('/cinemas')) return { data: [CINEMA_A, CINEMA_B] };
      if (url.startsWith('/admin/bookings?')) {
        return {
          data: [BOOKING_CONFIRMED],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        };
      }
      if (url === `/admin/bookings/${BOOKING_CONFIRMED.bookingId}`) {
        return { data: BOOKING_DETAIL };
      }
      return { data: [] };
    });

    const user = userEvent.setup();
    renderBookingsPage({
      user: {
        id: 'u-mgr',
        role: ROLES.MANAGER,
        email: 'mgr@cinevn.local',
        cinemaIds: [CINEMA_A.id],
      },
    });

    expect(await screen.findByText('K7M4Q9XT2P')).toBeInTheDocument();
    const cinemaSelect = screen.getByLabelText('Cụm rạp');
    expect(within(cinemaSelect).getByRole('option', { name: CINEMA_A.name })).toBeInTheDocument();
    expect(within(cinemaSelect).queryByRole('option', { name: CINEMA_B.name })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy đơn' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Chi tiết' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/Bắp ngọt lớn/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Hủy đơn đặt chỗ' })).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/SECRET-QR-DO-NOT-SHOW/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/secret-session/)).not.toBeInTheDocument();
  });

  it('isolates cached bookings across account and cinema scope switches', async () => {
    const queue = [
      [{ ...BOOKING_CONFIRMED, bookingCode: 'ADMINROW01' }],
      [{ ...BOOKING_CONFIRMED, bookingCode: 'MGRAROW01' }],
      [{ ...BOOKING_CONFIRMED, bookingCode: 'MGRBROW01' }],
    ];
    let fetchCount = 0;

    apiFetch.mockImplementation(async (url) => {
      if (url.startsWith('/cinemas')) return { data: [CINEMA_A, CINEMA_B] };
      if (url.startsWith('/admin/bookings?')) {
        const rows = queue[fetchCount] ?? [];
        fetchCount += 1;
        return {
          data: rows,
          pagination: { page: 1, pageSize: 10, total: rows.length, totalPages: 1 },
        };
      }
      return { data: [] };
    });

    const sharedClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
    });

    const view1 = renderBookingsPage({
      user: { id: 'u-admin', role: ROLES.ADMIN, email: 'a@cinevn.local', cinemaIds: [] },
      queryClient: sharedClient,
    });
    expect(await screen.findByText('ADMINROW01')).toBeInTheDocument();
    expect(fetchCount).toBe(1);
    view1.unmount();

    const view2 = renderBookingsPage({
      user: { id: 'u-mgra', role: ROLES.MANAGER, email: 'ma@cinevn.local', cinemaIds: [CINEMA_A.id] },
      queryClient: sharedClient,
    });
    expect(await screen.findByText('MGRAROW01')).toBeInTheDocument();
    expect(screen.queryByText('ADMINROW01')).not.toBeInTheDocument();
    expect(fetchCount).toBe(2);
    view2.unmount();

    renderBookingsPage({
      user: { id: 'u-mgrb', role: ROLES.MANAGER, email: 'mb@cinevn.local', cinemaIds: [CINEMA_B.id] },
      queryClient: sharedClient,
    });
    expect(await screen.findByText('MGRBROW01')).toBeInTheDocument();
    expect(screen.queryByText('MGRAROW01')).not.toBeInTheDocument();
    expect(fetchCount).toBe(3);
  });

  it('requires reason on admin cancel, handles 409 error without losing input, and cancels on retry', async () => {
    const user = userEvent.setup();
    let cancelled = false;
    apiFetch.mockImplementation(async (url, opts) => {
      if (url.startsWith('/cinemas')) return { data: [CINEMA_A] };
      if (url.startsWith('/admin/bookings?')) {
        return {
          data: [
            cancelled
              ? { ...BOOKING_CONFIRMED, status: BOOKING_STATUSES.CANCELLED }
              : BOOKING_CONFIRMED,
          ],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        };
      }
      if (url === `/admin/bookings/${BOOKING_CONFIRMED.bookingId}/cancel` && opts?.method === 'POST') {
        if (!cancelled) {
          cancelled = true;
          const err = new Error('Đơn đang có phiên thanh toán hoạt động');
          err.status = 409;
          err.code = 'PAYMENT_SESSION_ACTIVE';
          throw err;
        }
        return { data: { ...BOOKING_DETAIL, status: BOOKING_STATUSES.CANCELLED } };
      }
      return { data: [] };
    });

    renderBookingsPage();
    expect(await screen.findByText('K7M4Q9XT2P')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hủy đơn' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/không đồng nghĩa với hoàn tiền tự động/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận hủy đơn' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Vui lòng nhập lý do hủy tối thiểu 3 ký tự',
    );

    const reasonInput = within(dialog).getByLabelText('Lý do hủy đơn (bắt buộc)');
    await user.type(reasonInput, 'Khách báo đổi lịch chiếu do sự cố rạp');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận hủy đơn' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Đơn đang có phiên thanh toán hoạt động',
    );
    expect(reasonInput).toHaveValue('Khách báo đổi lịch chiếu do sự cố rạp');

    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận hủy đơn' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(apiFetch).toHaveBeenCalledWith(
      `/admin/bookings/${BOOKING_CONFIRMED.bookingId}/cancel`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ reason: 'Khách báo đổi lịch chiếu do sự cố rạp' }),
      }),
    );
    const table = screen.getByRole('table', { name: 'Danh sách đặt chỗ quản trị' });
    expect(await within(table).findByText('Đã hủy')).toBeInTheDocument();
  });

  it('fetches all cinema pages when >100 cinemas and bases unassigned notice on user.cinemaIds', async () => {
    const page2Cinema = { id: '00000000-0000-4000-8000-000000000102', name: 'Cinema Trang 2' };
    apiFetch.mockImplementation(async (url) => {
      if (url === '/cinemas?page=1&pageSize=100') {
        return {
          data: [CINEMA_A],
          pagination: { page: 1, pageSize: 100, total: 101, totalPages: 2 },
        };
      }
      if (url === '/cinemas?page=2&pageSize=100') {
        return {
          data: [page2Cinema],
          pagination: { page: 2, pageSize: 100, total: 101, totalPages: 2 },
        };
      }
      if (url.startsWith('/admin/bookings?')) {
        return {
          data: [],
          pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
        };
      }
      return { data: [] };
    });

    const mgrWithPage2 = renderBookingsPage({
      user: {
        id: 'u-mgr-p2',
        role: ROLES.MANAGER,
        email: 'mgr-p2@cinevn.local',
        cinemaIds: [page2Cinema.id],
      },
    });

    const cinemaSelect = screen.getByLabelText('Cụm rạp');
    expect(await within(cinemaSelect).findByRole('option', { name: page2Cinema.name })).toBeInTheDocument();
    expect(within(cinemaSelect).queryByRole('option', { name: CINEMA_A.name })).not.toBeInTheDocument();
    expect(screen.queryByText('Tài khoản Manager hiện chưa được gán cụm rạp nào.')).not.toBeInTheDocument();
    mgrWithPage2.unmount();

    renderBookingsPage({
      user: {
        id: 'u-mgr-empty',
        role: ROLES.MANAGER,
        email: 'mgr-empty@cinevn.local',
        cinemaIds: [],
      },
    });
    expect(await screen.findByText('Tài khoản Manager hiện chưa được gán cụm rạp nào.')).toBeInTheDocument();
  });

  it('constrains detail dialog to 90dvh with scrollable body region for long bookings', async () => {
    const user = userEvent.setup();
    const eightSeats = Array.from({ length: 8 }, (_, idx) => ({
      id: `00000000-0000-4000-8000-00000000071${idx}`,
      rowLabel: 'C',
      colNumber: idx + 1,
      seatType: 'vip',
      seatPrice: 120000,
    }));

    apiFetch.mockImplementation(async (url) => {
      if (url.startsWith('/cinemas')) return { data: [CINEMA_A] };
      if (url.startsWith('/admin/bookings?')) {
        return {
          data: [BOOKING_CONFIRMED],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        };
      }
      if (url === `/admin/bookings/${BOOKING_CONFIRMED.bookingId}`) {
        return { data: { ...BOOKING_DETAIL, seats: eightSeats } };
      }
      return { data: [] };
    });

    renderBookingsPage();
    expect(await screen.findByText('K7M4Q9XT2P')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Chi tiết' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveClass('max-h-[90dvh]', 'grid-rows-[auto_minmax(0,1fr)_auto]', 'overflow-hidden');

    const scrollRegion = within(dialog).getByRole('region', {
      name: 'Thông tin chi tiết đơn đặt chỗ',
    });
    expect(scrollRegion).toHaveClass('overflow-y-auto');
    expect(await within(scrollRegion).findByText(/Ghế C8/)).toBeInTheDocument();
    const cancelBtn = within(dialog).getByRole('button', { name: 'Hủy đơn đặt chỗ' });
    expect(cancelBtn).toBeInTheDocument();
    expect(scrollRegion.contains(cancelBtn)).toBe(false);
    expect(within(dialog).getAllByRole('button', { name: 'Đóng' }).length).toBeGreaterThanOrEqual(1);
  });
});
