import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema } from '@cinema/shared';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useInRouterContext } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOptionalAuth } from '@/contexts/AuthContext';

const registerFormSchema = registerSchema
  .extend({
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmPassword'],
  });

export default function RegisterPage({ onSubmitRegister }) {
  const [serverError, setServerError] = useState('');
  const [registeredEmail, setRegisteredEmail] = useState('');
  const auth = useOptionalAuth();
  const inRouter = useInRouterContext();

  const fullNameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const passwordId = useId();
  const confirmPasswordId = useId();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const submit = async (values) => {
    setServerError('');
    const payload = {
      fullName: values.fullName,
      email: values.email,
      phone: values.phone,
      password: values.password,
    };

    try {
      if (onSubmitRegister) {
        await onSubmitRegister(payload);
      } else if (auth) {
        await auth.registerAccount(payload);
      } else {
        throw new Error('Không tìm thấy AuthProvider');
      }

      setRegisteredEmail(payload.email);
      toast.success('Đăng ký tài khoản thành công');
    } catch (err) {
      setServerError(err.message || 'Đăng ký thất bại');
    }
  };

  if (registeredEmail) {
    return (
      <Card className="mx-auto w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-xl font-bold">
            <h1>Kiểm tra email xác thực</h1>
          </CardTitle>
          <CardDescription>
            Tài khoản với email <strong className="text-foreground">{registeredEmail}</strong> đã
            được tạo thành công.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Vui lòng mở liên kết xác thực được gửi đến hộp thư (hoặc kiểm tra Mailpit trong môi
            trường phát triển) trước khi đăng nhập.
          </p>
          {inRouter && (
            <div className="flex flex-wrap gap-2">
              <Button asChild className="flex-1">
                <Link to="/login">Đến trang đăng nhập</Link>
              </Button>
              <Button asChild variant="outline" className="flex-1">
                <Link to="/verify-email">Nhập mã xác thực</Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl font-bold">
          <h1>Đăng ký tài khoản</h1>
        </CardTitle>
        <CardDescription>
          Tạo tài khoản khách hàng để đặt vé nhanh và theo dõi lịch sử giao dịch.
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
            <Label htmlFor={fullNameId}>Họ và tên</Label>
            <Input
              id={fullNameId}
              type="text"
              autoComplete="name"
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? `${fullNameId}-error` : undefined}
              {...register('fullName')}
            />
            {errors.fullName && (
              <p id={`${fullNameId}-error`} className="text-xs text-destructive">
                {errors.fullName.message}
              </p>
            )}
          </div>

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
            <Label htmlFor={phoneId}>Số điện thoại</Label>
            <Input
              id={phoneId}
              type="tel"
              autoComplete="tel"
              placeholder="0901234567"
              aria-invalid={Boolean(errors.phone)}
              aria-describedby={errors.phone ? `${phoneId}-error` : undefined}
              {...register('phone')}
            />
            {errors.phone && (
              <p id={`${phoneId}-error`} className="text-xs text-destructive">
                {errors.phone.message}
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={passwordId}>Mật khẩu</Label>
            <Input
              id={passwordId}
              type="password"
              autoComplete="new-password"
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

          <div className="grid gap-1.5">
            <Label htmlFor={confirmPasswordId}>Xác nhận mật khẩu</Label>
            <Input
              id={confirmPasswordId}
              type="password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={
                errors.confirmPassword ? `${confirmPasswordId}-error` : undefined
              }
              {...register('confirmPassword')}
            />
            {errors.confirmPassword && (
              <p id={`${confirmPasswordId}-error`} className="text-xs text-destructive">
                {errors.confirmPassword.message}
              </p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Đang xử lý...' : 'Đăng ký tài khoản'}
          </Button>
        </form>

        {inRouter && (
          <div className="mt-5 border-t border-border pt-4 text-center text-sm text-muted-foreground">
            Đã có tài khoản?{' '}
            <Link to="/login" className="font-medium text-brand hover:underline">
              Đăng nhập
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
