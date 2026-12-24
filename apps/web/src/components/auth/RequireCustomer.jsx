import { Link, Navigate, useLocation } from 'react-router';
import { ROLES } from '@cinema/shared';
import { useOptionalAuth } from '@/contexts/AuthContext';

export default function RequireCustomer({ children }) {
  const location = useLocation();
  const { isInitializing, isAuthenticated, user } = useOptionalAuth() ?? {};

  if (isInitializing) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Đang kiểm tra phiên đăng nhập...
      </p>
    );
  }

  if (!isAuthenticated) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ from }} replace />;
  }

  if (user?.role !== ROLES.CUSTOMER) {
    return (
      <div
        role="alert"
        className="mx-auto my-8 max-w-lg space-y-3 rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive"
      >
        <p className="font-semibold">Trang lịch sử đặt vé chỉ dành cho tài khoản khách hàng.</p>
        <p className="text-muted-foreground">
          Bạn vẫn có thể tra cứu đơn đặt vé bất kỳ bằng mã đặt chỗ tại{' '}
          <Link to="/lookup" className="font-medium text-brand underline">
            Trang tra cứu vé
          </Link>
          .
        </p>
      </div>
    );
  }

  return children;
}
