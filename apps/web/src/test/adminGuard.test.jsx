import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiFetch } from '@/lib/apiClient';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useRoutes } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLES } from '@cinema/shared';
import RequireAdmin from '@/components/admin/RequireAdmin';
import AdminLayout from '@/layouts/AdminLayout';
import { router } from '@/router';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  refreshAccessToken: vi.fn(),
  registerAuthHandlers: vi.fn(),
  setInMemoryAccessToken: vi.fn(),
}));

function SessionSetter({ user, children }) {
  const { user: authUser, setSession } = useAuth();
  useEffect(() => {
    if (user) {
      setSession(user, 'fake-admin-token');
    }
  }, [user, setSession]);
  if (user && !authUser) {
    return null;
  }
  return children;
}

function renderWithAuth(ui, { user = null, initialEntries = ['/admin'] } = {}) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider skipInitialRefresh>
        <QueryClientProvider client={new QueryClient()}>
          <SessionSetter user={user}>{ui}</SessionSetter>
        </QueryClientProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

const adminRoute = router.routes.find((r) => r.path === '/').children.find((r) => r.path === 'admin');

function AdminRoutes() {
  return useRoutes([adminRoute]);
}

describe('RequireAdmin and AdminLayout', () => {
  // Load the chart bundle before timing the lazy route's access checks.
  beforeAll(async () => {
    await import('@/pages/AdminDashboardPage');
  });

  it('redirects unauthenticated users to /login', async () => {
    renderWithAuth(
      <Routes>
        <Route path="/login" element={<div>Trang đăng nhập</div>} />
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <div>Nội dung quản trị</div>
            </RequireAdmin>
          }
        />
      </Routes>,
    );

    expect(await screen.findByText('Trang đăng nhập')).toBeInTheDocument();
    expect(screen.queryByText('Nội dung quản trị')).not.toBeInTheDocument();
  });

  it.each([ROLES.CUSTOMER, ROLES.STAFF, ROLES.MANAGER])(
    'denies access with alert for non-admin role %s',
    async (role) => {
      renderWithAuth(
        <Routes>
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <div>Nội dung quản trị</div>
              </RequireAdmin>
            }
          />
        </Routes>,
        { user: { id: 'u1', email: `${role}@cinevn.local`, role } },
      );

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Bạn không có quyền truy cập khu vực quản trị');
      expect(screen.queryByText('Nội dung quản trị')).not.toBeInTheDocument();
    },
  );

  it('renders children when user role is admin', async () => {
    renderWithAuth(
      <Routes>
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <div>Nội dung quản trị</div>
            </RequireAdmin>
          }
        />
      </Routes>,
      { user: { id: 'u-admin', email: 'admin@cinevn.local', role: ROLES.ADMIN } },
    );

    expect(await screen.findByText('Nội dung quản trị')).toBeInTheDocument();
  });

  it('renders AdminLayout navigation with links to Cinemas, Screens, and Users for ADMIN and hides Users for MANAGER/STAFF', async () => {
    const { unmount } = renderWithAuth(
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route path="cinemas" element={<div>Trang cụm rạp</div>} />
          <Route path="screens" element={<div>Trang phòng chiếu</div>} />
          <Route path="users" element={<div>Trang người dùng</div>} />
        </Route>
      </Routes>,
      {
        user: { id: 'u-admin', email: 'admin@cinevn.local', role: ROLES.ADMIN },
        initialEntries: ['/admin/cinemas'],
      },
    );

    const nav = await screen.findByRole('navigation', { name: 'Điều hướng quản trị' });
    expect(nav).toBeInTheDocument();

    const cinemasLink = screen.getByRole('link', { name: 'Cụm rạp' });
    const screensLink = screen.getByRole('link', { name: 'Phòng chiếu' });
    const bookingsLink = screen.getByRole('link', { name: 'Đặt chỗ' });
    const usersLink = screen.getByRole('link', { name: 'Người dùng' });
    expect(cinemasLink).toHaveAttribute('href', '/admin/cinemas');
    expect(screensLink).toHaveAttribute('href', '/admin/screens');
    expect(bookingsLink).toHaveAttribute('href', '/admin/bookings');
    expect(usersLink).toHaveAttribute('href', '/admin/users');
    expect(screen.getByText('Trang cụm rạp')).toBeInTheDocument();
    unmount();

    for (const role of [ROLES.MANAGER, ROLES.STAFF]) {
      const view = renderWithAuth(
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="cinemas" element={<div>Trang cụm rạp</div>} />
          </Route>
        </Routes>,
        {
          user: { id: `u-${role}`, email: `${role}@cinevn.local`, role },
          initialEntries: ['/admin/cinemas'],
        },
      );
      await screen.findByRole('navigation', { name: 'Điều hướng quản trị' });
      expect(screen.queryByRole('link', { name: 'Người dùng' })).not.toBeInTheDocument();
      if (role === ROLES.MANAGER) {
        expect(screen.getByRole('link', { name: 'Đặt chỗ' })).toHaveAttribute('href', '/admin/bookings');
      } else {
        expect(screen.queryByRole('link', { name: 'Đặt chỗ' })).not.toBeInTheDocument();
      }
      view.unmount();
    }
  });

  it('links admins to cinema and catalog pages and keeps Movies active on edit', () => {
    renderWithAuth(
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route path="movies/:id/edit" element={<div>Sửa phim</div>} />
        </Route>
      </Routes>,
      { user: { id: 'u-admin', role: ROLES.ADMIN }, initialEntries: ['/admin/movies/123/edit'] },
    );

    expect(screen.getByRole('navigation', { name: 'Điều hướng quản trị' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cụm rạp' })).toHaveAttribute('href', '/admin/cinemas');
    expect(screen.getByRole('link', { name: 'Phòng chiếu' })).toHaveAttribute('href', '/admin/screens');
    expect(screen.getByRole('link', { name: 'Thể loại' })).toHaveAttribute('href', '/admin/genres');
    expect(screen.getByRole('link', { name: 'Combo' })).toHaveAttribute('href', '/admin/combos');
    expect(screen.getByRole('link', { name: 'Bảng giá' })).toHaveAttribute('href', '/admin/pricing');
    const movies = screen.getByRole('link', { name: 'Phim' });
    expect(movies).toHaveAttribute('href', '/admin/movies');
    expect(movies).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Sửa phim')).toBeInTheDocument();
  });

  it.each([ROLES.MANAGER, ROLES.STAFF])(
    'allows %s on the dashboard but blocks direct access to admin-only pages',
    async (role) => {
      const user = { id: `u-${role}`, email: `${role}@cinevn.local`, role };
      apiFetch.mockClear().mockResolvedValue({ data: null });
      const { unmount } = renderWithAuth(<AdminRoutes />, { user });
      if (role === ROLES.STAFF) {
        expect(await screen.findByRole('link', { name: 'Soát vé' })).toHaveAttribute('href', '/staff/check-in');
        expect(apiFetch).not.toHaveBeenCalled();
      } else {
        expect(await screen.findByText('Dashboard thống kê')).toBeInTheDocument();
        expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('/admin/analytics/dashboard?'));
      }
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Phim' })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Thể loại' })).not.toBeInTheDocument();
      unmount();

      for (const path of ['cinemas', 'screens', 'genres', 'movies', 'movies/new', 'movies/123/edit']) {
        const view = renderWithAuth(<AdminRoutes />, { user, initialEntries: ['/admin/' + path] });
        expect(await screen.findByRole('alert')).toHaveTextContent('Bạn không có quyền truy cập');
        view.unmount();
      }
    },
  );

  it('blocks customer on /admin even when allowedRoles includes manager and staff', async () => {
    renderWithAuth(<AdminRoutes />, {
      user: { id: 'u-cust', email: 'customer@cinevn.local', role: ROLES.CUSTOMER },
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Bạn không có quyền truy cập khu vực quản trị');
  });

  it('blocks STAFF on /admin/bookings and allows MANAGER with RequireAdmin allowedRoles', async () => {
    const bookingsRoute = adminRoute?.children?.find((r) => r.path === 'bookings');
    expect(bookingsRoute).toBeDefined();
    expect(bookingsRoute.element?.type?.name).toBe('RequireAdmin');

    const staffView = renderWithAuth(<AdminRoutes />, {
      user: { id: 'u-stf', email: 'staff@cinevn.local', role: ROLES.STAFF },
      initialEntries: ['/admin/bookings'],
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn không có quyền truy cập');
    staffView.unmount();

    apiFetch.mockClear().mockImplementation(async (url) => {
      if (url.startsWith('/cinemas')) return { data: [] };
      if (url.startsWith('/admin/bookings?')) {
        return { data: [], pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 } };
      }
      return { data: [] };
    });
    renderWithAuth(<AdminRoutes />, {
      user: { id: 'u-mgr', email: 'mgr@cinevn.local', role: ROLES.MANAGER, cinemaIds: [] },
      initialEntries: ['/admin/bookings'],
    });
    expect(await screen.findByRole('heading', { name: 'Quản lý đặt chỗ' })).toBeInTheDocument();
  });

  it('configures /admin index route in router.jsx to render dashboard instead of redirecting to cinemas', () => {
    const indexRoute = adminRoute?.children?.find((r) => r.index);
    const usersRoute = adminRoute?.children?.find((r) => r.path === 'users');

    expect(adminRoute).toBeDefined();
    expect(indexRoute).toBeDefined();
    expect(indexRoute.element?.type?.name).toBe('AdminDashboardRoute');
    expect(usersRoute).toBeDefined();
    expect(usersRoute.element?.type?.name).toBe('RequireAdmin');
  });

  it('hides admin-only navigation links from MANAGER and STAFF while keeping Showtimes for MANAGER', async () => {
    const adminOnlyLabels = [
      'Cụm rạp',
      'Phòng chiếu',
      'Sơ đồ ghế',
      'Phim',
      'Thể loại',
      'Combo',
      'Bảng giá',
      'Người dùng',
    ];

    const managerView = renderWithAuth(
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<div>Dashboard</div>} />
        </Route>
      </Routes>,
      { user: { id: 'u-mgr', email: 'mgr@cinevn.local', role: ROLES.MANAGER } },
    );
    await screen.findByRole('navigation', { name: 'Điều hướng quản trị' });
    expect(screen.getByRole('link', { name: 'Suất chiếu' })).toHaveAttribute('href', '/admin/showtimes');
    for (const label of adminOnlyLabels) {
      expect(screen.queryByRole('link', { name: label })).not.toBeInTheDocument();
    }
    managerView.unmount();

    const staffView = renderWithAuth(
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<div>Dashboard</div>} />
        </Route>
      </Routes>,
      { user: { id: 'u-stf', email: 'stf@cinevn.local', role: ROLES.STAFF } },
    );
    await screen.findByRole('navigation', { name: 'Điều hướng quản trị' });
    expect(screen.queryByRole('link', { name: 'Suất chiếu' })).not.toBeInTheDocument();
    for (const label of adminOnlyLabels) {
      expect(screen.queryByRole('link', { name: label })).not.toBeInTheDocument();
    }
    staffView.unmount();
  });
});
