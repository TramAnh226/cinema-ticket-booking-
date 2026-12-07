import { Film, LogOut, Moon, Search, Sun, Ticket, User } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { Link, NavLink, Outlet } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

export function RootLayout() {
  const { theme, setTheme } = useTheme();
  const auth = useOptionalAuth();
  const isDark = theme === 'dark';
  const themeLabel = isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
  const navClass = ({ isActive }) =>
    cn(
      'flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors sm:px-3 sm:text-sm',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      isActive
        ? 'bg-primary text-primary-foreground hover:bg-primary-hover'
        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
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

      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-2 px-4 py-3 sm:px-6 md:grid-cols-[1fr_auto_auto] md:gap-4">
          <Link
            to="/"
            className="flex min-h-11 w-fit items-center gap-2 rounded-md text-lg font-bold tracking-tight"
          >
            <Film className="size-6 text-brand" aria-hidden="true" />
            <span>CineVN</span>
          </Link>

          <nav
            className="col-span-2 row-start-2 grid grid-cols-3 gap-1 sm:gap-2 md:col-span-1 md:col-start-2 md:row-start-1 md:flex md:items-center"
            aria-label="Điều hướng chính"
          >
            <NavLink to="/" end className={navClass}>
              <Search className="size-4 shrink-0" aria-hidden="true" />
              <span>Trang chủ</span>
            </NavLink>
            <NavLink to="/lookup" className={navClass}>
              <Ticket className="size-4 shrink-0" aria-hidden="true" />
              <span>Tra cứu vé</span>
            </NavLink>
            {auth?.isAuthenticated ? (
              <button
                type="button"
                onClick={handleLogout}
                className={navClass({ isActive: false })}
                title={`Đăng xuất (${auth.user?.fullName || auth.user?.email || ''})`}
              >
                <LogOut className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{auth.user?.fullName || 'Đăng xuất'}</span>
              </button>
            ) : (
              <NavLink to="/login" className={navClass}>
                <User className="size-4 shrink-0" aria-hidden="true" />
                <span>Đăng nhập</span>
              </NavLink>
            )}
          </nav>
          <Button
            className="col-start-2 row-start-1 md:col-start-3"
            variant="ghost"
            size="icon"
            aria-label={themeLabel}
            title={themeLabel}
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
          >
            {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full min-w-0 max-w-7xl flex-1 scroll-mt-36 px-4 py-6 sm:px-6 md:scroll-mt-24"
      >
        <Outlet />
      </main>

      <footer className="border-t border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground sm:px-6 sm:text-sm">
        <p className="font-medium text-foreground">CineVN — Hệ thống đặt vé xem phim trực tuyến</p>
        <p className="mt-2">Đồ án môn Phát triển Ứng dụng Web</p>
      </footer>

      <Toaster />
    </div>
  );
}
