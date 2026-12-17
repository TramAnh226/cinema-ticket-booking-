import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, ROLES } from '@cinema/shared';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useInRouterContext, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOptionalAuth } from '@/contexts/AuthContext';

function LoginPageContent({ onSubmitLogin, inRouter, navigate, from }) {
  const [serverError, setServerError] = useState('');
  const auth = useOptionalAuth();

  const emailId = useId();
  const passwordId = useId();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = async (values) => {
    setServerError('');
    try {
      if (onSubmitLogin) {
        await onSubmitLogin(values);
        return;
      }

      if (!auth) {
        throw new Error('Không tìm thấy AuthProvider');
      }

      const session = await auth.login(values);
      toast.success('Đăng nhập thành công');

      const role = session?.user?.role;
      const defaultRoute = [ROLES.ADMIN, ROLES.MANAGER, ROLES.STAFF].includes(role)
        ? '/admin'
        : '/';
      navigate?.(from || defaultRoute, { replace: true });
    } catch (err) {
      setServerError(err.message || 'Đăng nhập thất bại');
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl font-bold">
          <h1>Đăng nhập tài khoản</h1>
        </CardTitle>
        <CardDescription>
          Access token chỉ lưu trong bộ nhớ phiên để bảo vệ tài khoản.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit(submit)} noValidate>
          {serverError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-card-foreground dark:text-destructive"
            >
              {serverError}
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor={emailId}>Email</Label>
            <Input
              id={emailId}
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? `${emailId}-error` : undefined}
              {...register('email')}
            />
            {errors.email && (
              <p id={`${emailId}-error`} className="text-xs text-destructive">
                {errors.email.message}
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={passwordId}>Mật khẩu</Label>
            <Input
              id={passwordId}
              type="password"
              autoComplete="current-password"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? `${passwordId}-error` : undefined}
              {...register('password')}
            />
            {errors.password && (
              <p id={`${passwordId}-error`} className="text-xs text-destructive">
                {errors.password.message}
              </p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Đang xử lý...' : 'Đăng nhập'}
          </Button>
        </form>

        {inRouter && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-sm text-muted-foreground">
            <Link to="/register" className="font-medium text-brand hover:underline">
              Chưa có tài khoản? Đăng ký
            </Link>
            <div className="flex items-center gap-3">
              <Link to="/forgot-password" className="hover:text-foreground hover:underline">
                Quên mật khẩu?
              </Link>
              <Link to="/verify-email" className="hover:text-foreground hover:underline">
                Xác thực email
              </Link>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function LoginPageWithRouter({ onSubmitLogin }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <LoginPageContent
      onSubmitLogin={onSubmitLogin}
      inRouter
      navigate={navigate}
      from={location.state?.from || null}
    />
  );
}

export default function LoginPage({ onSubmitLogin }) {
  const inRouter = useInRouterContext();
  return inRouter ? (
    <LoginPageWithRouter onSubmitLogin={onSubmitLogin} />
  ) : (
    <LoginPageContent onSubmitLogin={onSubmitLogin} inRouter={false} />
  );
}
