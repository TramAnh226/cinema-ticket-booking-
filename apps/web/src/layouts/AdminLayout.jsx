import { NavLink, Outlet } from 'react-router';
import { ROLES } from '@cinema/shared';
import { useOptionalAuth } from '@/contexts/AuthContext';

const navLinkClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-primary text-primary-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
  }`;

export default function AdminLayout() {
  const role = useOptionalAuth()?.user?.role;
  const isAdmin = role === ROLES.ADMIN;
  const isAdminOrManager = role === ROLES.ADMIN || role === ROLES.MANAGER;

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-6">
      <aside className="rounded-2xl border border-border bg-card p-2 text-card-foreground lg:p-4">
        <nav aria-label="Điều hướng quản trị" className="grid grid-cols-2 gap-1 sm:flex sm:flex-wrap lg:flex-col">
          {isAdmin && (
            <>
              <NavLink to="/admin/cinemas" className={navLinkClass}>
                Cụm rạp
              </NavLink>
              <NavLink to="/admin/screens" className={navLinkClass}>
                Phòng chiếu
              </NavLink>
              <NavLink to="/admin/seats" className={navLinkClass}>
                Sơ đồ ghế
              </NavLink>
            </>
          )}
          {isAdminOrManager && (
            <>
              <NavLink to="/admin/showtimes" className={navLinkClass}>
                Suất chiếu
              </NavLink>
              <NavLink to="/admin/bookings" className={navLinkClass}>
                Đặt chỗ
              </NavLink>
            </>
          )}
          {isAdmin && (
            <>
              <NavLink to="/admin/movies" className={navLinkClass}>
                Phim
              </NavLink>
              <NavLink to="/admin/genres" className={navLinkClass} aria-label="Thể loại">
                {({ isPending, isActive }) => (
                  <span className="relative block sm:max-lg:pr-6">
                    Thể loại
                    {isPending && !isActive && (
                      <span
                        role="status"
                        className="absolute top-1/2 right-0 -translate-y-1/2 transition-opacity delay-150 starting:opacity-0"
                      >
                        <span className="sr-only">Đang tải thể loại…</span>
                        <span className="block size-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin" />
                      </span>
                    )}
                  </span>
                )}
              </NavLink>
              <NavLink to="/admin/combos" className={navLinkClass}>
                Combo
              </NavLink>
              <NavLink to="/admin/pricing" className={navLinkClass}>
                Bảng giá
              </NavLink>
              <NavLink to="/admin/users" className={navLinkClass}>
                Người dùng
              </NavLink>
            </>
          )}
        </nav>
      </aside>
      <section className="min-w-0 rounded-2xl border border-border bg-card p-3 text-card-foreground sm:p-5 lg:p-6">
        <Outlet />
      </section>
    </div>
  );
}
