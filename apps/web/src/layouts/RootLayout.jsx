import { ROLES } from '@cinema/shared';
import { Film, History, LogOut, Moon, Sun, Ticket, User } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { Link, NavLink, Outlet, useMatch } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import './cinema-shell.css';

export function RootLayout() {
  const { theme, setTheme } = useTheme();
  const auth = useOptionalAuth();
  const checkout = useMatch('/showtimes/:showtimeId/checkout');
  const isDark = theme === 'dark';
  const themeLabel = isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
  const navClass = ({ isActive }) =>
    cn(
      'relative inline-flex min-h-11 items-center gap-2 px-1 text-sm font-semibold',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      isActive
        ? 'text-foreground after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground'
        : 'text-muted-foreground hover:text-foreground',
    );

  const handleLogout = async () => {
    await auth?.logout();
    toast.success('Đã đăng xuất');
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Chuyển đến nội dung chính
      </a>

      <header className="relative z-40 border-b border-border bg-background">
        <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-x-4 px-4 pt-3 sm:px-6 lg:grid-cols-[auto_1fr_auto] lg:gap-8 lg:px-8 lg:py-3">
          <Link
            to="/"
            className="col-start-1 row-start-1 inline-flex min-h-11 w-fit items-center gap-2 text-2xl font-extrabold tracking-tight"
          >
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Film className="size-5" aria-hidden="true" /></span>
            <span>Cine<span className="text-brand">VN</span></span>
          </Link>

          <nav
            className="col-span-2 row-start-2 flex flex-wrap items-center gap-x-4 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:justify-center lg:gap-x-6"
            aria-label="Điều hướng chính"
          >
            <NavLink to="/" end className={navClass}>
              <span>Trang chủ</span>
            </NavLink>
            <NavLink to="/movies" className={navClass}>
              <span>Phim</span>
            </NavLink>
            <NavLink to="/lookup" className={navClass}>
              <Ticket className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
              <span>Tra cứu vé</span>
            </NavLink>
            {auth?.isAuthenticated && auth.user?.role === ROLES.CUSTOMER && (
              <NavLink to="/my-bookings" className={navClass}>
                <History className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
                <span>Vé của tôi</span>
              </NavLink>
            )}
            {auth?.isAuthenticated && ['admin', 'manager', 'staff'].includes(auth.user?.role) && (
              <>
                <NavLink to="/staff/check-in" className={navClass}>Soát vé</NavLink>
                {['admin', 'manager'].includes(auth.user?.role) && (
                  <NavLink to="/admin" className={navClass}>Quản trị</NavLink>
                )}
              </>
            )}
            {auth?.isAuthenticated ? (
              <>
                <NavLink to="/profile" className={navClass}>
                  <User className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
                  <span>Hồ sơ</span>
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className={navClass({ isActive: false })}
                  title={`Đăng xuất (${auth.user?.fullName || auth.user?.email || ''})`}
                >
                  <LogOut className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              </>
            ) : (
              <NavLink
                to="/login"
                state={checkout ? { from: checkout.pathname } : undefined}
                className={navClass}
              >
                <User className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
                <span>Đăng nhập</span>
              </NavLink>
            )}
          </nav>
          <Button
            className="col-start-2 row-start-1 lg:col-start-3"
            variant="ghost"
            size="icon"
            aria-label={themeLabel}
            title={themeLabel}
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
          >
            {isDark ? <Sun className="size-5" aria-hidden="true" /> : <Moon className="size-5" aria-hidden="true" />}
          </Button>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 pt-4 pb-12 sm:px-6 sm:pt-6 lg:px-8 lg:pb-16"
      >
        <Outlet />
      </main>

      <footer className="border-t border-border text-sm text-muted-foreground">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-4 py-8 sm:px-6 lg:px-8">
          <div>
            <p className="mb-1 text-xl font-bold tracking-tight text-foreground">Cine<span className="text-brand">VN</span></p>
            <p>Hệ thống đặt vé xem phim trực tuyến</p>
          </div>
          <nav aria-label="Điều hướng cuối trang" className="flex flex-wrap gap-4 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a:hover]:underline">
            <Link to="/movies">Khám phá phim</Link>
            <Link to="/lookup">Tra cứu vé</Link>
          </nav>
        </div>
      </footer>

      <Toaster />
    </div>
  );
}
