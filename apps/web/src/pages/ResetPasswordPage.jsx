import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema } from '@cinema/shared';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useInRouterContext, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { applyServerFieldErrors } from '@/lib/formFieldErrors';

const resetFormSchema = resetPasswordSchema
  .extend({
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmPassword'],
  });

export default function ResetPasswordPage({ onSubmitReset }) {
  const auth = useOptionalAuth();
  const inRouter = useInRouterContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tokenFromUrl] = useState(() => searchParams.get('token') || '');

  useEffect(() => {
    if (searchParams.has('token')) {
      const next = new URLSearchParams(searchParams);
      next.delete('token');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [serverError, setServerError] = useState('');
  const [completedMessage, setCompletedMessage] = useState('');

  const tokenId = useId();
  const newPasswordId = useId();
  const confirmPasswordId = useId();

  const {
    register,
    setError,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetFormSchema),
    defaultValues: {
      token: tokenFromUrl,
      newPassword: '',
      confirmPassword: '',
    },
  });

  const submit = async (values) => {
    setServerError('');
    const payload = {
      token: values.token,
      newPassword: values.newPassword,
    };

    try {
      const res = onSubmitReset
        ? await onSubmitReset(payload)
        : auth
          ? await auth.resetPassword(payload)
          : Promise.reject(new Error('Không tìm thấy AuthProvider'));

      setCompletedMessage(
        res?.message || 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.',
      );
      toast.success('Đặt lại mật khẩu thành công');
    } catch (err) {
      applyServerFieldErrors(err, setError, ['token', 'newPassword']);
      setServerError(err.message || 'Không thể đặt lại mật khẩu');
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl font-bold">
          <h1>Đặt lại mật khẩu</h1>
        </CardTitle>
        <CardDescription>
          Mật khẩu mới cần tối thiểu 8 ký tự, gồm ít nhất 1 chữ hoa và 1 chữ số.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {completedMessage ? (
          <div className="space-y-4 rounded-lg border border-border bg-muted/60 p-4">
            <p className="text-sm font-medium text-foreground">{completedMessage}</p>
            {inRouter && (
              <Button asChild className="w-full">
                <Link to="/login">Đăng nhập ngay</Link>
              </Button>
            )}
          </div>
        ) : (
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
              <Label htmlFor={tokenId}>Mã đặt lại mật khẩu</Label>
              <Input
                id={tokenId}
                type="text"
                placeholder="Dán mã từ email"
                aria-invalid={Boolean(errors.token)}
                aria-describedby={errors.token ? `${tokenId}-error` : undefined}
                {...register('token')}
              />
              {errors.token && (
                <p id={`${tokenId}-error`} className="text-xs text-destructive">
                  {errors.token.message}
                </p>
              )}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={newPasswordId}>Mật khẩu mới</Label>
              <Input
                id={newPasswordId}
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.newPassword)}
                aria-describedby={errors.newPassword ? `${newPasswordId}-error` : undefined}
                {...register('newPassword')}
              />
              {errors.newPassword && (
                <p id={`${newPasswordId}-error`} className="text-xs text-destructive">
                  {errors.newPassword.message}
                </p>
              )}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={confirmPasswordId}>Xác nhận mật khẩu mới</Label>
              <Input
                id={confirmPasswordId}
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.confirmPassword)}
                aria-describedby={errors.confirmPassword ? `${confirmPasswordId}-error` : undefined}
                {...register('confirmPassword')}
              />
              {errors.confirmPassword && (
                <p id={`${confirmPasswordId}-error`} className="text-xs text-destructive">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Đang cập nhật...' : 'Xác nhận đặt lại mật khẩu'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
