import { Film, Search, Ticket, User } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';

export function RootLayout() {
  const navClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
      isActive ? 'bg-rose-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <Film className="h-6 w-6 text-rose-500" aria-hidden="true" />
            <span>CineVN</span>
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Điều hướng chính">
            <NavLink to="/" end className={navClass}>
              <Search className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Lịch chiếu</span>
            </NavLink>
            <NavLink to="/lookup" className={navClass}>
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>Tra cứu vé</span>
            </NavLink>
            <NavLink to="/login" className={navClass}>
              <User className="h-4 w-4" aria-hidden="true" />
              <span>Đăng nhập</span>
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-800 py-6 text-center text-xs text-slate-400">
        Cinema Ticket Booking System — Đồ án Môn Phát triển Ứng dụng Web
      </footer>
    </div>
  );
}
