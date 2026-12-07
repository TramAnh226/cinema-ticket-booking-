import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@cinema/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';

export default function LoginPage({ onSubmitLogin }) {
  const [serverError, setServerError] = useState('');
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
      }
    } catch (err) {
      setServerError(err.message || 'Đăng nhập thất bại');
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-card-foreground">
      <h1 className="text-xl font-bold">Đăng nhập tài khoản</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Access token chỉ lưu trong bộ nhớ phiên để bảo vệ tài khoản.
      </p>

      <form className="mt-5 space-y-4" onSubmit={handleSubmit(submit)} noValidate>
        {serverError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-card-foreground dark:text-destructive"
          >
            {serverError}
          </div>
        )}

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-card-foreground">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none"
            {...register('email')}
          />
          {errors.email && <p className="mt-1 text-xs text-destructive">{errors.email.message}</p>}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-card-foreground">
            Mật khẩu
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none"
            {...register('password')}
          />
          {errors.password && (
            <p className="mt-1 text-xs text-destructive">{errors.password.message}</p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Đang xử lý...' : 'Đăng nhập'}
        </Button>
      </form>
    </div>
  );
}
