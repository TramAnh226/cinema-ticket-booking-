import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES, SHOWTIME_FORMATS, SHOWTIME_STATUSES, formatDateVN, formatTimeVN } from '@cinema/shared';
import AdminShowtimesPage from '@/pages/admin/AdminShowtimesPage';
import AdminLayout from '@/layouts/AdminLayout';
import RequireAdmin from '@/components/admin/RequireAdmin';
import { router } from '@/router';
import { apiFetch } from '@/lib/apiClient';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  refreshAccessToken: vi.fn(),
  registerAuthHandlers: vi.fn(),
  setInMemoryAccessToken: vi.fn(),
}));

const CINEMA_1 = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Cinema Quận 1',
  isActive: true,
};

const SCREEN_1 = {
  id: '00000000-0000-4000-8000-000000000011',
  cinemaId: CINEMA_1.id,
  name: 'Phòng 1',
  isActive: true,
};

const MOVIE_1 = {
  id: '00000000-0000-4000-8000-000000000101',
  title: 'Dune: Phần Hai',
  durationMinutes: 166,
  status: 'now_showing',
};

const SAMPLE_SHOWTIMES = [
  {
    id: '00000000-0000-4000-8000-000000000401',
    movieId: MOVIE_1.id,
    movieTitle: MOVIE_1.title,
    cinemaId: CINEMA_1.id,
    cinemaName: CINEMA_1.name,
    screenId: SCREEN_1.id,
    screenName: SCREEN_1.name,
    format: SHOWTIME_FORMATS.TWO_D,
    startsAt: '2026-12-20T07:00:00.000Z',
    endsAt: '2026-12-20T10:00:00.000Z',
    status: SHOWTIME_STATUSES.SCHEDULED,
  },
  {
    id: '00000000-0000-4000-8000-000000000402',
    movieId: MOVIE_1.id,
    movieTitle: 'Phim Đang Mở Bán',
    cinemaId: CINEMA_1.id,
    cinemaName: CINEMA_1.name,
    screenId: SCREEN_1.id,
    screenName: SCREEN_1.name,
    format: SHOWTIME_FORMATS.IMAX,
    startsAt: '2026-12-20T11:00:00.000Z',
    endsAt: '2026-12-20T13:30:00.000Z',
    status: SHOWTIME_STATUSES.ON_SALE,
  },
  {
    id: '00000000-0000-4000-8000-000000000403',
    movieId: MOVIE_1.id,
    movieTitle: 'Phim Đang Chiếu',
    cinemaId: CINEMA_1.id,
    cinemaName: CINEMA_1.name,
    screenId: SCREEN_1.id,
    screenName: SCREEN_1.name,
    format: SHOWTIME_FORMATS.THREE_D,
    startsAt: '2026-12-20T03:00:00.000Z',
    endsAt: '2026-12-20T05:00:00.000Z',
    status: SHOWTIME_STATUSES.STARTED,
  },
  {
    id: '00000000-0000-4000-8000-000000000404',
    movieId: MOVIE_1.id,
    movieTitle: 'Phim Đã Kết Thúc',
    cinemaId: CINEMA_1.id,
    cinemaName: CINEMA_1.name,
    screenId: SCREEN_1.id,
    screenName: SCREEN_1.name,
    format: SHOWTIME_FORMATS.TWO_D,
    startsAt: '2026-12-19T03:00:00.000Z',
    endsAt: '2026-12-19T05:00:00.000Z',
    status: SHOWTIME_STATUSES.COMPLETED,
  },
];

function setupApiMock({
  showtimes = SAMPLE_SHOWTIMES,
  onShowtimesList,
  onCreate,
  onUpdate,
  onStatus,
} = {}) {
  apiFetch.mockImplementation(async (url, opts = {}) => {
    const method = (opts.method || 'GET').toUpperCase();
    if (method === 'GET' && url.startsWith('/cinemas')) {
      return { data: [CINEMA_1] };
    }
    if (method === 'GET' && url.startsWith('/screens')) {
      return { data: [SCREEN_1] };
    }
    if (method === 'GET' && url.startsWith('/movies')) {
      return { data: [MOVIE_1] };
    }
    if (method === 'GET' && url.startsWith('/admin/showtimes')) {
      if (onShowtimesList) return onShowtimesList(url);
      return { data: showtimes };
    }
    if (method === 'POST' && url === '/showtimes') {
      if (onCreate) return onCreate(JSON.parse(opts.body));
      return { data: SAMPLE_SHOWTIMES[0] };
    }
    if (method === 'PATCH' && /^\/showtimes\/[^/]+\/status$/.test(url)) {
      if (onStatus) return onStatus(url, JSON.parse(opts.body));
      return { data: { ...SAMPLE_SHOWTIMES[0], status: SHOWTIME_STATUSES.ON_SALE } };
    }
    if (method === 'PATCH' && /^\/showtimes\/[^/]+$/.test(url)) {
      if (onUpdate) return onUpdate(url, JSON.parse(opts.body));
      return { data: SAMPLE_SHOWTIMES[0] };
    }
    throw new Error(`Unexpected apiFetch: ${method} ${url}`);
  });
}

function renderShowtimesPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRefresh>
          <AdminShowtimesPage />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function SessionGate({ user, children }) {
  const { user: currentUser, setSession } = useAuth();

  useEffect(() => {
    if (user) {
      setSession(user, 'test-token');
    }
  }, [user, setSession]);

  return !user || currentUser ? children : null;
}

describe('AdminShowtimesPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('loads admin showtimes in DataTable with VN time & status badges, applies filters, and shows empty state', async () => {
    const user = userEvent.setup();
    setupApiMock({
      onShowtimesList: (url) => {
        if (url.includes('status=completed') && url.includes('format=IMAX')) {
          return { data: [] };
        }
        return { data: SAMPLE_SHOWTIMES };
      },
    });

    renderShowtimesPage();

    expect(screen.getByRole('heading', { name: 'Quản lý suất chiếu' })).toBeInTheDocument();
    expect(await screen.findByText('Dune: Phần Hai')).toBeInTheDocument();
    expect(screen.getByText('Phim Đang Mở Bán')).toBeInTheDocument();

    for (const col of ['Phim', 'Rạp / Phòng', 'Định dạng', 'Thời gian', 'Trạng thái', 'Thao tác']) {
      expect(screen.getByRole('columnheader', { name: col })).toBeInTheDocument();
    }

    const expectedDate = formatDateVN(SAMPLE_SHOWTIMES[0].startsAt);
    const expectedTimeRange = `${formatTimeVN(SAMPLE_SHOWTIMES[0].startsAt)} - ${formatTimeVN(SAMPLE_SHOWTIMES[0].endsAt)}`;
    expect(screen.getAllByText(expectedDate).length).toBeGreaterThan(0);
    expect(screen.getByText(expectedTimeRange)).toBeInTheDocument();

    const table = screen.getByRole('table');
    for (const badge of ['Đã lên lịch', 'Đang mở bán', 'Đang chiếu', 'Đã kết thúc']) {
      expect(within(table).getByText(badge)).toBeInTheDocument();
    }

    await user.selectOptions(screen.getByLabelText('Lọc cụm rạp'), CINEMA_1.id);
    fireEvent.change(screen.getByLabelText('Lọc ngày'), { target: { value: '2026-12-20' } });
    await user.selectOptions(screen.getByLabelText('Lọc trạng thái'), SHOWTIME_STATUSES.COMPLETED);
    await user.selectOptions(screen.getByLabelText('Lọc định dạng'), SHOWTIME_FORMATS.IMAX);

    expect(await screen.findByText('Chưa có suất chiếu nào.')).toBeInTheDocument();
    const listCalls = apiFetch.mock.calls.filter(([url]) => url.startsWith('/admin/showtimes'));
    const lastUrl = listCalls[listCalls.length - 1][0];
    expect(lastUrl).toContain(`cinemaId=${CINEMA_1.id}`);
    expect(lastUrl).toContain('date=2026-12-20');
    expect(lastUrl).toContain('status=completed');
    expect(lastUrl).toContain('format=IMAX');
  });

  it('shows error alert with Retry button when GET /admin/showtimes fails and recovers on retry', async () => {
    const user = userEvent.setup();
    let failedOnce = false;
    setupApiMock({
      onShowtimesList: () => {
        if (!failedOnce) {
          failedOnce = true;
          const err = new Error('Phiên đăng nhập đã hết hạn');
          err.status = 401;
          err.code = 'UNAUTHORIZED';
          throw err;
        }
        return { data: SAMPLE_SHOWTIMES };
      },
    });

    renderShowtimesPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Phiên đăng nhập đã hết hạn');
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Dune: Phần Hai')).toBeInTheDocument();
  });

  it('validates create showtime form against createShowtimeSchema and submits ISO +07:00 payload', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn().mockResolvedValue({ data: SAMPLE_SHOWTIMES[0] });
    setupApiMock({ onCreate });

    renderShowtimesPage();
    await screen.findByText('Dune: Phần Hai');

    await user.click(screen.getByRole('button', { name: 'Thêm suất chiếu' }));
    const dialog = await screen.findByRole('dialog');

    // Empty submit blocked by validation
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(onCreate).not.toHaveBeenCalled();

    await user.selectOptions(within(dialog).getByLabelText('Phim'), MOVIE_1.id);
    await user.selectOptions(within(dialog).getByLabelText('Cụm rạp'), CINEMA_1.id);
    const screenSelect = within(dialog).getByLabelText('Phòng chiếu');
    await waitFor(() => {
      expect(within(screenSelect).getByRole('option', { name: SCREEN_1.name })).toBeInTheDocument();
    });
    await user.selectOptions(screenSelect, SCREEN_1.id);
    await user.selectOptions(within(dialog).getByLabelText('Định dạng'), SHOWTIME_FORMATS.IMAX);

    // Invalid range: endsAt <= startsAt
    fireEvent.change(within(dialog).getByLabelText('Bắt đầu'), {
      target: { value: '2026-12-20T14:00' },
    });
    fireEvent.change(within(dialog).getByLabelText('Kết thúc'), {
      target: { value: '2026-12-20T13:00' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(
      await within(dialog).findByText('Thời gian kết thúc phải sau thời gian bắt đầu'),
    ).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();

    // Valid range -> POST /showtimes with +07:00 offset
    fireEvent.change(within(dialog).getByLabelText('Kết thúc'), {
      target: { value: '2026-12-20T17:00' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({
        movieId: MOVIE_1.id,
        screenId: SCREEN_1.id,
        format: SHOWTIME_FORMATS.IMAX,
        startsAt: '2026-12-20T14:00:00+07:00',
        endsAt: '2026-12-20T17:00:00+07:00',
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('edits scheduled showtime sending only changed fields and disables edit for non-scheduled showtimes', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn().mockResolvedValue({
      data: { ...SAMPLE_SHOWTIMES[0], format: SHOWTIME_FORMATS.THREE_D },
    });
    setupApiMock({ onUpdate });

    renderShowtimesPage();
    await screen.findByText('Dune: Phần Hai');

    const onSaleEditBtn = screen.queryByRole('button', {
      name: `Sửa Phim Đang Mở Bán ${formatTimeVN(SAMPLE_SHOWTIMES[1].startsAt)}`,
    });
    if (onSaleEditBtn) {
      expect(onSaleEditBtn).toBeDisabled();
    }

    const scheduledEditBtn = screen.getByRole('button', {
      name: `Sửa Dune: Phần Hai ${formatTimeVN(SAMPLE_SHOWTIMES[0].startsAt)}`,
    });
    expect(scheduledEditBtn).not.toBeDisabled();
    await user.click(scheduledEditBtn);

    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Định dạng'), SHOWTIME_FORMATS.THREE_D);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(`/showtimes/${SAMPLE_SHOWTIMES[0].id}`, {
        format: SHOWTIME_FORMATS.THREE_D,
      });
    });
  });

  it('transitions showtime status sequentially with confirmation dialog and hides transition on completed', async () => {
    const user = userEvent.setup();
    const onStatus = vi.fn().mockResolvedValue({
      data: { ...SAMPLE_SHOWTIMES[0], status: SHOWTIME_STATUSES.ON_SALE },
    });
    setupApiMock({ onStatus });

    renderShowtimesPage();
    await screen.findByText('Dune: Phần Hai');

    expect(screen.getByRole('button', { name: 'Mở bán Dune: Phần Hai' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bắt đầu chiếu Phim Đang Mở Bán' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hoàn tất Phim Đang Chiếu' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /(Mở bán|Bắt đầu chiếu|Hoàn tất) Phim Đã Kết Thúc/ }),
    ).not.toBeInTheDocument();

    // Cancel confirmation -> no PATCH
    await user.click(screen.getByRole('button', { name: 'Mở bán Dune: Phần Hai' }));
    const cancelDialog = await screen.findByRole('alertdialog');
    await user.click(within(cancelDialog).getByRole('button', { name: 'Hủy' }));
    expect(onStatus).not.toHaveBeenCalled();

    // Confirm -> PATCH /showtimes/:id/status with { status: 'on_sale' }
    await user.click(screen.getByRole('button', { name: 'Mở bán Dune: Phần Hai' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Xác nhận' }));

    await waitFor(() => {
      expect(onStatus).toHaveBeenCalledWith(`/showtimes/${SAMPLE_SHOWTIMES[0].id}/status`, {
        status: SHOWTIME_STATUSES.ON_SALE,
      });
    });
  });

  it('surfaces backend business errors for overlap, ended movie, short duration, invalid transition, and 403/404', async () => {
    const user = userEvent.setup();
    const createErrors = [
      Object.assign(new Error('Suất chiếu bị trùng lịch phòng chiếu'), {
        status: 409,
        code: 'SHOWTIME_OVERLAP',
      }),
      Object.assign(new Error('Phim đã ngừng chiếu'), {
        status: 409,
        code: 'MOVIE_ENDED',
      }),
      Object.assign(new Error('Thời lượng suất chiếu ngắn hơn thời lượng phim'), {
        status: 400,
        code: 'VALIDATION_ERROR',
      }),
      Object.assign(new Error('Bạn không có quyền thực hiện thao tác này'), {
        status: 403,
        code: 'FORBIDDEN',
      }),
    ];
    let createIdx = 0;

    setupApiMock({
      onCreate: () => {
        throw createErrors[createIdx++];
      },
      onStatus: () => {
        throw Object.assign(new Error('Chuyển trạng thái suất chiếu không hợp lệ'), {
          status: 409,
          code: 'INVALID_SHOWTIME_STATUS_TRANSITION',
        });
      },
    });

    renderShowtimesPage();
    await screen.findByText('Dune: Phần Hai');

    await user.click(screen.getByRole('button', { name: 'Thêm suất chiếu' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Phim'), MOVIE_1.id);
    await user.selectOptions(within(dialog).getByLabelText('Cụm rạp'), CINEMA_1.id);
    const screenSelect = within(dialog).getByLabelText('Phòng chiếu');
    await waitFor(() => {
      expect(within(screenSelect).getByRole('option', { name: SCREEN_1.name })).toBeInTheDocument();
    });
    await user.selectOptions(screenSelect, SCREEN_1.id);
    fireEvent.change(within(dialog).getByLabelText('Bắt đầu'), {
      target: { value: '2026-12-20T14:00' },
    });
    fireEvent.change(within(dialog).getByLabelText('Kết thúc'), {
      target: { value: '2026-12-20T17:00' },
    });

    for (const expectedMsg of [
      'Suất chiếu bị trùng lịch phòng chiếu',
      'Phim đã ngừng chiếu',
      'Thời lượng suất chiếu ngắn hơn thời lượng phim',
      'Bạn không có quyền thực hiện thao tác này',
    ]) {
      await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(expectedMsg);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    }

    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }));

    // 409 INVALID_SHOWTIME_STATUS_TRANSITION
    await user.click(screen.getByRole('button', { name: 'Mở bán Dune: Phần Hai' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Xác nhận' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Chuyển trạng thái suất chiếu không hợp lệ',
    );
  });

  it('wires /admin/showtimes in AdminLayout and router allowing ADMIN & MANAGER while blocking STAFF & CUSTOMER', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/showtimes']}>
        <AuthProvider skipInitialRefresh>
          <SessionGate user={{ id: 'u-admin', role: ROLES.ADMIN, email: 'admin@cinevn.local' }}>
            <Routes>
              <Route path="/admin" element={<AdminLayout />}>
                <Route path="showtimes" element={<div>Trang Suất chiếu</div>} />
              </Route>
            </Routes>
          </SessionGate>
        </AuthProvider>
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Điều hướng quản trị' });
    expect(await within(nav).findByRole('link', { name: 'Suất chiếu' })).toHaveAttribute(
      'href',
      '/admin/showtimes',
    );
    unmount();

    const rootRoute = router.routes[0];
    const adminRoute = rootRoute.children.find((r) => r.path === 'admin');
    const showtimesRoute = adminRoute?.children?.find((r) => r.path === 'showtimes');
    expect(showtimesRoute).toBeDefined();
    expect(showtimesRoute.element?.props?.allowedRoles).toEqual(
      expect.arrayContaining([ROLES.ADMIN, ROLES.MANAGER]),
    );
    expect(showtimesRoute.element?.props?.allowedRoles).not.toContain(ROLES.STAFF);
    expect(showtimesRoute.element?.props?.allowedRoles).not.toContain(ROLES.CUSTOMER);

    for (const allowedRole of [ROLES.ADMIN, ROLES.MANAGER]) {
      const view = render(
        <MemoryRouter initialEntries={['/admin/showtimes']}>
          <AuthProvider skipInitialRefresh>
            <SessionGate user={{ id: `u-${allowedRole}`, role: allowedRole, email: `${allowedRole}@cinevn.local` }}>
              <Routes>
                <Route
                  path="/admin/showtimes"
                  element={
                    <RequireAdmin allowedRoles={[ROLES.ADMIN, ROLES.MANAGER]}>
                      <div>Trang quản lý suất chiếu</div>
                    </RequireAdmin>
                  }
                />
              </Routes>
            </SessionGate>
          </AuthProvider>
        </MemoryRouter>,
      );
      expect(await screen.findByText('Trang quản lý suất chiếu')).toBeInTheDocument();
      view.unmount();
    }

    for (const blockedRole of [ROLES.STAFF, ROLES.CUSTOMER]) {
      const view = render(
        <MemoryRouter initialEntries={['/admin/showtimes']}>
          <AuthProvider skipInitialRefresh>
            <SessionGate user={{ id: `u-${blockedRole}`, role: blockedRole, email: `${blockedRole}@cinevn.local` }}>
              <Routes>
                <Route
                  path="/admin/showtimes"
                  element={
                    <RequireAdmin allowedRoles={[ROLES.ADMIN, ROLES.MANAGER]}>
                      <div>Trang quản lý suất chiếu</div>
                    </RequireAdmin>
                  }
                />
              </Routes>
            </SessionGate>
          </AuthProvider>
        </MemoryRouter>,
      );
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Bạn không có quyền truy cập khu vực quản trị',
      );
      view.unmount();
    }
  });

  it('filters cinema dropdowns to assigned cinemaIds for MANAGER role', async () => {
    const user = userEvent.setup();
    const assignedCinema = { id: 'cin-1', name: 'Cinema Quận 1', isActive: true };
    const otherCinema = { id: 'cin-2', name: 'Cinema Thủ Đức', isActive: true };

    apiFetch.mockImplementation(async (url) => {
      if (url.startsWith('/cinemas')) return { data: [assignedCinema, otherCinema] };
      if (url.startsWith('/movies')) return { data: [MOVIE_1] };
      if (url.startsWith('/admin/showtimes')) return { data: [] };
      return { data: [] };
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <AuthProvider skipInitialRefresh>
            <SessionGate
              user={{
                id: 'u-manager',
                role: ROLES.MANAGER,
                email: 'manager@cinevn.local',
                cinemaIds: ['cin-1'],
              }}
            >
              <AdminShowtimesPage />
              <Toaster />
            </SessionGate>
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const filterSelect = await screen.findByLabelText('Lọc cụm rạp');
    await waitFor(() => {
      expect(within(filterSelect).getByRole('option', { name: assignedCinema.name })).toBeInTheDocument();
    });
    expect(within(filterSelect).queryByRole('option', { name: otherCinema.name })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm suất chiếu' }));
    const dialog = await screen.findByRole('dialog');
    const modalCinemaSelect = within(dialog).getByLabelText('Cụm rạp');
    expect(within(modalCinemaSelect).getByRole('option', { name: assignedCinema.name })).toBeInTheDocument();
    expect(within(modalCinemaSelect).queryByRole('option', { name: otherCinema.name })).not.toBeInTheDocument();
  });

  it('isolates cached admin showtimes when switching between ADMIN, MANAGER A, and MANAGER B', async () => {
    const cinemaA = { id: 'cin-1', name: 'Cinema Quận 1', isActive: true };
    const cinemaB = { id: 'cin-2', name: 'Cinema Thủ Đức', isActive: true };
    const adminShowtime = {
      ...SAMPLE_SHOWTIMES[0],
      id: '00000000-0000-4000-8000-000000000501',
      movieTitle: 'Suất Admin Toàn Hệ Thống',
      cinemaId: cinemaA.id,
      cinemaName: cinemaA.name,
    };
    const managerAShowtime = {
      ...SAMPLE_SHOWTIMES[0],
      id: '00000000-0000-4000-8000-000000000502',
      movieTitle: 'Suất Manager A',
      cinemaId: cinemaA.id,
      cinemaName: cinemaA.name,
    };
    const managerBShowtime = {
      ...SAMPLE_SHOWTIMES[0],
      id: '00000000-0000-4000-8000-000000000503',
      movieTitle: 'Suất Manager B',
      cinemaId: cinemaB.id,
      cinemaName: cinemaB.name,
    };

    const responsesByRoleQueue = [
      [adminShowtime],
      [managerAShowtime],
      [managerBShowtime],
    ];
    let showtimeFetchCount = 0;

    apiFetch.mockImplementation(async (url) => {
      if (url.startsWith('/cinemas')) return { data: [cinemaA, cinemaB] };
      if (url.startsWith('/movies')) return { data: [MOVIE_1] };
      if (url.startsWith('/admin/showtimes')) {
        const rows = responsesByRoleQueue[showtimeFetchCount] ?? [];
        showtimeFetchCount += 1;
        return { data: rows };
      }
      return { data: [] };
    });

    const sharedQueryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity },
        mutations: { retry: false },
      },
    });

    const renderWithUser = (sessionUser) => (
      <MemoryRouter>
        <QueryClientProvider client={sharedQueryClient}>
          <AuthProvider skipInitialRefresh>
            <SessionGate user={sessionUser}>
              <AdminShowtimesPage />
              <Toaster />
            </SessionGate>
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>
    );

    const view1 = render(
      renderWithUser({ id: 'u-admin', role: ROLES.ADMIN, email: 'admin@cinevn.local', cinemaIds: [] }),
    );
    expect(await screen.findByText('Suất Admin Toàn Hệ Thống')).toBeInTheDocument();
    expect(showtimeFetchCount).toBe(1);
    view1.unmount();

    const view2 = render(
      renderWithUser({ id: 'u-mgr-a', role: ROLES.MANAGER, email: 'mgra@cinevn.local', cinemaIds: ['cin-1'] }),
    );
    expect(await screen.findByText('Suất Manager A')).toBeInTheDocument();
    expect(screen.queryByText('Suất Admin Toàn Hệ Thống')).not.toBeInTheDocument();
    expect(showtimeFetchCount).toBe(2);
    view2.unmount();

    render(
      renderWithUser({ id: 'u-mgr-b', role: ROLES.MANAGER, email: 'mgrb@cinevn.local', cinemaIds: ['cin-2'] }),
    );
    expect(await screen.findByText('Suất Manager B')).toBeInTheDocument();
    expect(screen.queryByText('Suất Manager A')).not.toBeInTheDocument();
    expect(showtimeFetchCount).toBe(3);
  });

  it('omits startsAt and endsAt from PATCH when editing only format of a showtime with non-zero seconds', async () => {
    const user = userEvent.setup();
    const showtimeWithSeconds = {
      ...SAMPLE_SHOWTIMES[0],
      id: '00000000-0000-4000-8000-000000000601',
      startsAt: '2026-12-26T10:00:35+07:00',
      endsAt: '2026-12-26T12:30:45+07:00',
      format: SHOWTIME_FORMATS.TWO_D,
      status: SHOWTIME_STATUSES.SCHEDULED,
    };
    const onUpdate = vi.fn().mockResolvedValue({
      data: { ...showtimeWithSeconds, format: SHOWTIME_FORMATS.THREE_D },
    });
    setupApiMock({ showtimes: [showtimeWithSeconds], onUpdate });

    renderShowtimesPage();
    await screen.findByText(showtimeWithSeconds.movieTitle);

    await user.click(
      screen.getByRole('button', {
        name: `Sửa ${showtimeWithSeconds.movieTitle} ${formatTimeVN(showtimeWithSeconds.startsAt)}`,
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Định dạng'), SHOWTIME_FORMATS.THREE_D);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(`/showtimes/${showtimeWithSeconds.id}`, {
        format: SHOWTIME_FORMATS.THREE_D,
      });
    });
    const sentPayload = onUpdate.mock.calls[0][1];
    expect(sentPayload).not.toHaveProperty('startsAt');
    expect(sentPayload).not.toHaveProperty('endsAt');
  });

  it('maps 422 VALIDATION_ERROR fieldErrors to showtime inputs with aria-invalid and aria-describedby', async () => {
    const user = userEvent.setup();
    const validationErr = new Error('Dữ liệu đầu vào không hợp lệ');
    validationErr.status = 422;
    validationErr.code = 'VALIDATION_ERROR';
    validationErr.details = {
      fieldErrors: {
        endsAt: ['Thời lượng suất chiếu ngắn hơn thời lượng phim'],
      },
    };
    setupApiMock({
      onCreate: () => {
        throw validationErr;
      },
    });

    renderShowtimesPage();
    await screen.findByText('Dune: Phần Hai');

    await user.click(screen.getByRole('button', { name: 'Thêm suất chiếu' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Phim'), MOVIE_1.id);
    await user.selectOptions(within(dialog).getByLabelText('Cụm rạp'), CINEMA_1.id);
    const screenSelect = within(dialog).getByLabelText('Phòng chiếu');
    await waitFor(() => {
      expect(within(screenSelect).getByRole('option', { name: SCREEN_1.name })).toBeInTheDocument();
    });
    await user.selectOptions(screenSelect, SCREEN_1.id);
    const startsAtInput = within(dialog).getByLabelText('Bắt đầu');
    const endsAtInput = within(dialog).getByLabelText('Kết thúc');
    fireEvent.change(startsAtInput, { target: { value: '2026-12-20T14:00' } });
    fireEvent.change(endsAtInput, { target: { value: '2026-12-20T17:00' } });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    const endsAtError = await within(dialog).findByText(
      'Thời lượng suất chiếu ngắn hơn thời lượng phim',
    );
    expect(endsAtInput).toHaveAttribute('aria-invalid', 'true');
    expect(endsAtError.id).toBeTruthy();
    expect((endsAtInput.getAttribute('aria-describedby') || '').split(/\s+/)).toContain(
      endsAtError.id,
    );
  });

  it('disables status transition confirmation button in AlertDialog while status mutation is pending', async () => {
    const user = userEvent.setup();
    let resolveStatus;
    setupApiMock({
      onStatus: () =>
        new Promise((resolve) => {
          resolveStatus = resolve;
        }),
    });

    renderShowtimesPage();
    await screen.findByText('Dune: Phần Hai');

    await user.click(screen.getByRole('button', { name: 'Mở bán Dune: Phần Hai' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    const confirmBtn = within(confirmDialog).getByRole('button', { name: 'Xác nhận' });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(confirmBtn).toBeDisabled();
    });

    await act(async () => {
      resolveStatus({ data: { ...SAMPLE_SHOWTIMES[0], status: SHOWTIME_STATUSES.ON_SALE } });
    });
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });
});
