import { Navigate } from 'react-router';
import { ROLES } from '@cinema/shared/constants';
import { useOptionalAuth } from '@/contexts/AuthContext';

export default function RequireAdmin({ children, allowedRoles = [ROLES.ADMIN] }) {
  const { isInitializing, isAuthenticated, user } = useOptionalAuth() ?? {};

  if (isInitializing) {
    return <p className="py-8 text-center text-sm text-muted-foreground">Đang kiểm tra quyền...</p>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user?.role)) {
    return (
      <div
        role="alert"
        className="mx-auto my-8 max-w-lg rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm font-medium text-destructive"
      >
        Bạn không có quyền truy cập khu vực quản trị
      </div>
    );
  }

  return children;
}
