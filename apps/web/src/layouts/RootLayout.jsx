import { Film, Search, Ticket, User } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { Toaster } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';

export function RootLayout() {
  const navClass = ({ isActive }) =>
    cn(
      'flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors sm:px-3 sm:text-sm',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      isActive
        ? 'bg-primary text-primary-foreground hover:bg-primary-hover'
        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
    );

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Chuyển đến nội dung chính
      </a>

      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-3 sm:px-6 md:flex-row md:items-center md:justify-between">
          <Link
            to="/"
            className="flex min-h-11 w-fit items-center gap-2 rounded-md text-lg font-bold tracking-tight"
          >
            <Film className="size-6 text-brand" aria-hidden="true" />
            <span>CineVN</span>
          </Link>

          <nav
            className="grid grid-cols-3 gap-1 sm:gap-2 md:flex md:items-center"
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
            <NavLink to="/login" className={navClass}>
              <User className="size-4 shrink-0" aria-hidden="true" />
              <span>Đăng nhập</span>
            </NavLink>
          </nav>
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

      <Toaster theme="dark" />
    </div>
  );
}
