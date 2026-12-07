import { zodResolver } from '@hookform/resolvers/zod';
import { resendVerificationSchema, verifyEmailSchema } from '@cinema/shared';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useInRouterContext, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOptionalAuth } from '@/contexts/AuthContext';

export default function VerifyEmailPage({ onVerifyEmail, onResendVerification }) {
  const auth = useOptionalAuth();
  const inRouter = useInRouterContext();
  const [searchParams] = useSearchParams();
  const tokenFromUrl = searchParams.get('token') || '';

  const [status, setStatus] = useState(tokenFromUrl ? 'verifying' : 'idle');
  const [message, setMessage] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const attemptedTokenRef = useRef('');

  const tokenId = useId();
  const resendEmailId = useId();

  const tokenForm = useForm({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { token: tokenFromUrl },
  });

  const resendForm = useForm({
    resolver: zodResolver(resendVerificationSchema),
    defaultValues: { email: '' },
  });

  const executeVerify = useCallback(
    async (rawToken) => {
      setStatus('verifying');
      setMessage('');
      try {
        const res = onVerifyEmail
          ? await onVerifyEmail(rawToken)
          : auth
            ? await auth.verifyEmail(rawToken)
            : Promise.reject(new Error('Không tìm thấy AuthProvider'));

        setStatus('success');
        setMessage(res?.message || 'Xác thực email thành công. Bạn có thể đăng nhập ngay.');
        toast.success('Xác thực email thành công');
      } catch (err) {
        setStatus('error');
        setMessage(err.message || 'Liên kết xác thực không hợp lệ hoặc đã hết hạn');
      }
    },
    [auth, onVerifyEmail],
  );

  useEffect(() => {
    if (!tokenFromUrl || attemptedTokenRef.current === tokenFromUrl) return;
    attemptedTokenRef.current = tokenFromUrl;
    executeVerify(tokenFromUrl);
  }, [tokenFromUrl, executeVerify]);

  const submitToken = async ({ token }) => {
    await executeVerify(token);
  };

  const submitResend = async ({ email }) => {
    setResendMessage('');
    try {
      const res = onResendVerification
        ? await onResendVerification(email)
        : auth
          ? await auth.resendVerification(email)
          : Promise.reject(new Error('Không tìm thấy AuthProvider'));

      const msg =
        res?.message ||
        'Nếu email tồn tại và chưa xác thực, hệ thống đã gửi lại liên kết xác thực.';
      setResendMessage(msg);
      toast.success('Đã tiếp nhận yêu cầu gửi lại email');
    } catch (err) {
      setResendMessage(err.message || 'Không thể gửi lại email xác thực');
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl font-bold">
          <h1>Xác thực địa chỉ email</h1>
        </CardTitle>
        <CardDescription>
          Kích hoạt tài khoản để sử dụng đầy đủ chức năng đặt vé và quản lý hồ sơ.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {status === 'verifying' && (
          <div className="rounded-lg border border-border bg-muted px-3 py-3 text-sm text-foreground">
            Đang xác thực tài khoản của bạn...
          </div>
        )}

        {status === 'success' && (
          <div className="space-y-3 rounded-lg border border-border bg-muted/60 p-4">
            <p className="text-sm font-medium text-foreground">{message}</p>
            {inRouter && (
              <Button asChild className="w-full">
                <Link to="/login">Đăng nhập ngay</Link>
              </Button>
            )}
          </div>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-card-foreground dark:text-destructive"
          >
            {message}
          </div>
        )}

        {status !== 'success' && (
          <form className="space-y-3" onSubmit={tokenForm.handleSubmit(submitToken)} noValidate>
            <div className="grid gap-1.5">
              <Label htmlFor={tokenId}>Mã xác thực email</Label>
              <Input
                id={tokenId}
                type="text"
                placeholder="Dán mã xác thực từ email"
                aria-invalid={Boolean(tokenForm.formState.errors.token)}
                aria-describedby={tokenForm.formState.errors.token ? `${tokenId}-error` : undefined}
                {...tokenForm.register('token')}
              />
              {tokenForm.formState.errors.token && (
                <p id={`${tokenId}-error`} className="text-xs text-destructive">
                  {tokenForm.formState.errors.token.message}
                </p>
              )}
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={tokenForm.formState.isSubmitting || status === 'verifying'}
            >
              {tokenForm.formState.isSubmitting ? 'Đang xác thực...' : 'Xác thực email'}
            </Button>
          </form>
        )}

        <div className="border-t border-border pt-4">
          <form className="space-y-3" onSubmit={resendForm.handleSubmit(submitResend)} noValidate>
            <div className="grid gap-1.5">
              <Label htmlFor={resendEmailId}>Chưa nhận được email? Gửi lại liên kết</Label>
              <Input
                id={resendEmailId}
                type="email"
                autoComplete="email"
                placeholder="nhap-email@example.com"
                aria-invalid={Boolean(resendForm.formState.errors.email)}
                aria-describedby={
                  resendForm.formState.errors.email ? `${resendEmailId}-error` : undefined
                }
                {...resendForm.register('email')}
              />
              {resendForm.formState.errors.email && (
                <p id={`${resendEmailId}-error`} className="text-xs text-destructive">
                  {resendForm.formState.errors.email.message}
                </p>
              )}
            </div>
            <Button
              type="submit"
              variant="outline"
              className="w-full"
              disabled={resendForm.formState.isSubmitting}
            >
              {resendForm.formState.isSubmitting ? 'Đang gửi...' : 'Gửi lại email xác thực'}
            </Button>
            {resendMessage && <p className="text-xs text-muted-foreground">{resendMessage}</p>}
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
