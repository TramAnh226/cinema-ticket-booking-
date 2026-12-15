import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '@cinema/shared';
import RequireAdmin from '@/components/admin/RequireAdmin';
import AdminLayout from '@/layouts/AdminLayout';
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

  it('renders AdminLayout navigation with links to Cinemas and Screens and Outlet', () => {
    render(
      <MemoryRouter initialEntries={['/admin/cinemas']}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="cinemas" element={<div>Trang cụm rạp</div>} />
            <Route path="screens" element={<div>Trang phòng chiếu</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Điều hướng quản trị' });
    expect(nav).toBeInTheDocument();

    const cinemasLink = screen.getByRole('link', { name: 'Cụm rạp' });
    const screensLink = screen.getByRole('link', { name: 'Phòng chiếu' });
    expect(cinemasLink).toHaveAttribute('href', '/admin/cinemas');
    expect(screensLink).toHaveAttribute('href', '/admin/screens');
    expect(screen.getByText('Trang cụm rạp')).toBeInTheDocument();
  });
});
