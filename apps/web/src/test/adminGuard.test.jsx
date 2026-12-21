import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '@cinema/shared';
import RequireAdmin from '@/components/admin/RequireAdmin';
import AdminLayout from '@/layouts/AdminLayout';
import AdminDashboardPage from '@/pages/AdminDashboardPage';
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
        <SessionSetter user={user}>{ui}</SessionSetter>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('RequireAdmin and AdminLayout', () => {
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
    const usersLink = screen.getByRole('link', { name: 'Người dùng' });
    expect(cinemasLink).toHaveAttribute('href', '/admin/cinemas');
    expect(screensLink).toHaveAttribute('href', '/admin/screens');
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
      view.unmount();
    }
  });

  it.each([ROLES.MANAGER, ROLES.STAFF])(
    'allows %s on /admin dashboard via allowedRoles but blocks /admin/cinemas and /admin/screens',
    async (role) => {
      const user = { id: `u-${role}`, email: `${role}@cinevn.local`, role };
      const adminRoutes = (
        <Routes>
          <Route
            path="/admin"
            element={
              <RequireAdmin allowedRoles={[ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF]}>
                <AdminLayout />
              </RequireAdmin>
            }
          >
            <Route index element={<AdminDashboardPage />} />
            <Route
              path="cinemas"
              element={
                <RequireAdmin>
                  <div>Trang cụm rạp</div>
                </RequireAdmin>
              }
            />
            <Route
              path="screens"
              element={
                <RequireAdmin>
                  <div>Trang phòng chiếu</div>
                </RequireAdmin>
              }
            />
          </Route>
        </Routes>
      );

      const { unmount } = renderWithAuth(adminRoutes, { user, initialEntries: ['/admin'] });
      expect(await screen.findByText('Bảng điều khiển Vận hành & Quản trị')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      unmount();

      for (const blockedPath of ['/admin/cinemas', '/admin/screens']) {
        const view = renderWithAuth(adminRoutes, { user, initialEntries: [blockedPath] });
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Bạn không có quyền truy cập khu vực quản trị');
        expect(screen.queryByText('Trang cụm rạp')).not.toBeInTheDocument();
        expect(screen.queryByText('Trang phòng chiếu')).not.toBeInTheDocument();
        view.unmount();
      }
    },
  );

  it('blocks customer on /admin even when allowedRoles includes manager and staff', async () => {
    renderWithAuth(
      <Routes>
        <Route
          path="/admin"
          element={
            <RequireAdmin allowedRoles={[ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF]}>
              <AdminDashboardPage />
            </RequireAdmin>
          }
        />
      </Routes>,
      { user: { id: 'u-cust', email: 'customer@cinevn.local', role: ROLES.CUSTOMER } },
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Bạn không có quyền truy cập khu vực quản trị');
  });

  it('configures /admin index route in router.jsx to render dashboard instead of redirecting to cinemas', () => {
    const rootRoute = router.routes.find((r) => r.path === '/');
    const adminRoute = rootRoute?.children?.find((r) => r.path === 'admin');
    const indexRoute = adminRoute?.children?.find((r) => r.index);
    const usersRoute = adminRoute?.children?.find((r) => r.path === 'users');

    expect(adminRoute).toBeDefined();
    expect(indexRoute).toBeDefined();
    expect(indexRoute.element?.type?.name).toBe('AdminDashboardRoute');
    expect(usersRoute).toBeDefined();
    expect(usersRoute.element?.type?.name).toBe('RequireAdmin');
  });
});
