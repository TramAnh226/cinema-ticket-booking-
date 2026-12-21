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
  const isAdmin = useOptionalAuth()?.user?.role === ROLES.ADMIN;

  return (
    <div className="grid gap-6 md:grid-cols-[220px_1fr]">
      <aside className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
        <nav aria-label="Điều hướng quản trị" className="flex flex-col gap-1">
          <NavLink to="/admin/cinemas" className={navLinkClass}>
            Cụm rạp
          </NavLink>
          <NavLink to="/admin/screens" className={navLinkClass}>
            Phòng chiếu
          </NavLink>
          <NavLink to="/admin/combos" className={navLinkClass}>
            Combo
          </NavLink>
          <NavLink to="/admin/pricing" className={navLinkClass}>
            Bảng giá
          </NavLink>
          {isAdmin && (
            <NavLink to="/admin/users" className={navLinkClass}>
              Người dùng
            </NavLink>
          )}
        </nav>
      </aside>
      <section className="min-w-0 rounded-2xl border border-border bg-card p-6 text-card-foreground">
        <Outlet />
      </section>
    </div>
  );
}
