import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema } from '@cinema/shared';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useInRouterContext } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { applyServerFieldErrors } from '@/lib/formFieldErrors';

export default function ForgotPasswordPage({ onSubmitForgot }) {
  const [serverError, setServerError] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState('');
  const auth = useOptionalAuth();
  const inRouter = useInRouterContext();
  const emailId = useId();

  const {
    register,
    setError,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const submit = async ({ email }) => {
    setServerError('');
    try {
      const res = onSubmitForgot
        ? await onSubmitForgot(email)
        : auth
          ? await auth.forgotPassword(email)
          : Promise.reject(new Error('Không tìm thấy AuthProvider'));

      const msg =
        res?.message ||
        'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.';
      setSubmittedMessage(msg);
      toast.success('Đã tiếp nhận yêu cầu đặt lại mật khẩu');
    } catch (err) {
      applyServerFieldErrors(err, setError, ['email']);
      setServerError(err.message || 'Không thể gửi yêu cầu đặt lại mật khẩu');
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl font-bold">
          <h1>Quên mật khẩu</h1>
        </CardTitle>
        <CardDescription>
          Nhập email tài khoản của bạn để nhận liên kết đặt lại mật khẩu mới.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {submittedMessage ? (
          <div className="space-y-4 rounded-lg border border-border bg-muted/60 p-4">
            <p className="text-sm text-foreground">{submittedMessage}</p>
            {inRouter && (
              <div className="flex flex-wrap gap-2">
                <Button asChild className="flex-1">
                  <Link to="/login">Quay lại đăng nhập</Link>
                </Button>
                <Button asChild variant="outline" className="flex-1">
                  <Link to="/reset-password">Nhập mã đặt lại</Link>
                </Button>
              </div>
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

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Đang gửi...' : 'Gửi hướng dẫn đặt lại mật khẩu'}
            </Button>
          </form>
        )}

        {inRouter && !submittedMessage && (
          <div className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
            <Link to="/login" className="font-medium text-brand hover:underline">
              Quay lại trang đăng nhập
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
