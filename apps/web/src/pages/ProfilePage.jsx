import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema, formatDateVN, updateProfileSchema } from '@cinema/shared';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useInRouterContext, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { applyServerFieldErrors } from '@/lib/formFieldErrors';

const ROLE_LABELS = {
  customer: 'Khách hàng',
  staff: 'Nhân viên rạp',
  manager: 'Quản lý rạp',
  admin: 'Quản trị viên',
};

const changePasswordFormSchema = changePasswordSchema
  .extend({
    confirmNewPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmNewPassword'],
  });

function ProfilePageInner({ initialUser, onUpdateProfile, onChangePassword, navigate }) {
  const auth = useOptionalAuth();
  const inRouter = useInRouterContext();
  const activeUser = initialUser || auth?.user || null;

  const [profileError, setProfileError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const fullNameId = useId();
  const phoneId = useId();
  const currentPasswordId = useId();
  const newPasswordId = useId();
  const confirmPasswordId = useId();

  const profileForm = useForm({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      fullName: activeUser?.fullName || '',
      phone: activeUser?.phone || '',
    },
  });

  useEffect(() => {
    if (activeUser) {
      profileForm.reset({
        fullName: activeUser.fullName || '',
        phone: activeUser.phone || '',
      });
    }
  }, [activeUser, profileForm]);

  const passwordForm = useForm({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
    },
  });

  if (auth?.isInitializing && !initialUser) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Đang tải thông tin tài khoản...
      </div>
    );
  }

  if (!activeUser) {
    return (
      <Card className="mx-auto w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-xl font-bold">Yêu cầu đăng nhập</CardTitle>
          <CardDescription>Vui lòng đăng nhập để xem và cập nhật hồ sơ cá nhân.</CardDescription>
        </CardHeader>
        <CardContent>
          {inRouter && (
            <Button asChild className="w-full">
              <Link to="/login" state={{ from: '/profile' }}>
                Đến trang đăng nhập
              </Link>
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  const submitProfile = async (values) => {
    setProfileError('');
    try {
      if (onUpdateProfile) {
        await onUpdateProfile(values);
      } else if (auth) {
        await auth.updateProfile(values);
      } else {
        throw new Error('Không tìm thấy AuthProvider');
      }
      toast.success('Đã cập nhật thông tin hồ sơ');
    } catch (err) {
      applyServerFieldErrors(err, profileForm.setError, ['fullName', 'phone']);
      setProfileError(err.message || 'Cập nhật hồ sơ thất bại');
    }
  };

  const submitPassword = async (values) => {
    setPasswordError('');
    const payload = {
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    };

    try {
      if (onChangePassword) {
        await onChangePassword(payload);
      } else if (auth) {
        await auth.changePassword(payload);
      } else {
        throw new Error('Không tìm thấy AuthProvider');
      }
      passwordForm.reset();
      toast.success('Đổi mật khẩu thành công. Vui lòng đăng nhập lại.');
      navigate?.('/login', { replace: true });
    } catch (err) {
      applyServerFieldErrors(err, passwordForm.setError, ['currentPassword', 'newPassword']);
      setPasswordError(err.message || 'Đổi mật khẩu thất bại');
    }
  };

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6 md:grid-cols-2">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-xl font-bold">
                <h1>Hồ sơ cá nhân</h1>
              </CardTitle>
              <CardDescription className="mt-1">{activeUser.email}</CardDescription>
            </div>
            <Badge variant="secondary">{ROLE_LABELS[activeUser.role] || activeUser.role}</Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            <p>
              Trạng thái email:{' '}
              <span className="font-medium text-foreground">
                {activeUser.emailVerifiedAt
                  ? `Đã xác thực (${formatDateVN(activeUser.emailVerifiedAt)})`
                  : 'Chưa xác thực'}
              </span>
            </p>
            {Array.isArray(activeUser.cinemaIds) && activeUser.cinemaIds.length > 0 && (
              <p className="mt-1">
                Số cụm rạp được phân công:{' '}
                <span className="font-medium text-foreground">{activeUser.cinemaIds.length}</span>
              </p>
            )}
          </div>

          <form className="space-y-4" onSubmit={profileForm.handleSubmit(submitProfile)} noValidate>
            {profileError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-card-foreground dark:text-destructive"
              >
                {profileError}
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor={fullNameId}>Họ và tên</Label>
              <Input
                id={fullNameId}
                type="text"
                aria-invalid={Boolean(profileForm.formState.errors.fullName)}
                aria-describedby={
                  profileForm.formState.errors.fullName ? `${fullNameId}-error` : undefined
                }
                {...profileForm.register('fullName')}
              />
              {profileForm.formState.errors.fullName && (
                <p id={`${fullNameId}-error`} className="text-xs text-destructive">
                  {profileForm.formState.errors.fullName.message}
                </p>
              )}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={phoneId}>Số điện thoại</Label>
              <Input
                id={phoneId}
                type="tel"
                aria-invalid={Boolean(profileForm.formState.errors.phone)}
                aria-describedby={
                  profileForm.formState.errors.phone ? `${phoneId}-error` : undefined
                }
                {...profileForm.register('phone')}
              />
              {profileForm.formState.errors.phone && (
                <p id={`${phoneId}-error`} className="text-xs text-destructive">
                  {profileForm.formState.errors.phone.message}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={profileForm.formState.isSubmitting}>
              {profileForm.formState.isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-bold">Đổi mật khẩu</CardTitle>
          <CardDescription>
            Sau khi đổi mật khẩu, mọi phiên đăng nhập hiện có sẽ bị thu hồi để bảo vệ tài khoản.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form
            className="space-y-4"
            onSubmit={passwordForm.handleSubmit(submitPassword)}
            noValidate
          >
            {passwordError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-card-foreground dark:text-destructive"
              >
                {passwordError}
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor={currentPasswordId}>Mật khẩu hiện tại</Label>
              <Input
                id={currentPasswordId}
                type="password"
                autoComplete="current-password"
                aria-invalid={Boolean(passwordForm.formState.errors.currentPassword)}
                aria-describedby={
                  passwordForm.formState.errors.currentPassword
                    ? `${currentPasswordId}-error`
                    : undefined
                }
                {...passwordForm.register('currentPassword')}
              />
              {passwordForm.formState.errors.currentPassword && (
                <p id={`${currentPasswordId}-error`} className="text-xs text-destructive">
                  {passwordForm.formState.errors.currentPassword.message}
                </p>
              )}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={newPasswordId}>Mật khẩu mới</Label>
              <Input
                id={newPasswordId}
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(passwordForm.formState.errors.newPassword)}
                aria-describedby={
                  passwordForm.formState.errors.newPassword ? `${newPasswordId}-error` : undefined
                }
                {...passwordForm.register('newPassword')}
              />
              {passwordForm.formState.errors.newPassword && (
                <p id={`${newPasswordId}-error`} className="text-xs text-destructive">
                  {passwordForm.formState.errors.newPassword.message}
                </p>
              )}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={confirmPasswordId}>Xác nhận mật khẩu mới</Label>
              <Input
                id={confirmPasswordId}
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(passwordForm.formState.errors.confirmNewPassword)}
                aria-describedby={
                  passwordForm.formState.errors.confirmNewPassword
                    ? `${confirmPasswordId}-error`
                    : undefined
                }
                {...passwordForm.register('confirmNewPassword')}
              />
              {passwordForm.formState.errors.confirmNewPassword && (
                <p id={`${confirmPasswordId}-error`} className="text-xs text-destructive">
                  {passwordForm.formState.errors.confirmNewPassword.message}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={passwordForm.formState.isSubmitting}>
              {passwordForm.formState.isSubmitting ? 'Đang cập nhật...' : 'Đổi mật khẩu'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function ProfilePageWithRouter(props) {
  const navigate = useNavigate();
  return <ProfilePageInner {...props} navigate={navigate} />;
}

export default function ProfilePage(props) {
  const inRouter = useInRouterContext();
  return inRouter ? <ProfilePageWithRouter {...props} /> : <ProfilePageInner {...props} />;
}
