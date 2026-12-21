import { Link } from 'react-router';
import { ROLES } from '@cinema/shared';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';

export default function AdminDashboardPage() {
  const auth = useOptionalAuth();
  const isAdmin = auth?.user?.role === ROLES.ADMIN;

  return (
    <section className="space-y-6 rounded-2xl border border-border bg-card p-6 text-card-foreground">
      <div>
        <h1 className="text-xl font-bold">Bảng điều khiển Vận hành & Quản trị</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Route được tách bundle riêng bằng React.lazy() để giữ kích thước tải ban đầu nhỏ hơn 250 KB
          (gzip).
        </p>
      </div>

      {isAdmin && (
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/admin/users">Quản lý Người dùng & Phân quyền</Link>
          </Button>
        </div>
      )}
    </section>
  );
}
