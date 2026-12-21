import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '@cinema/shared';
import AdminUsersPage from '../pages/AdminUsersPage';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import ProfilePage from '../pages/ProfilePage';
import ResetPasswordPage from '../pages/ResetPasswordPage';

function ResetPasswordHarness({ onSubmitReset }) {
  const location = useLocation();
  return (
    <>
      <span data-testid="reset-search">{location.search}</span>
      <ResetPasswordPage onSubmitReset={onSubmitReset} />
    </>
  );
}

describe('Account, Password Reset/Change & Admin Users FE Pages', () => {
  it('submits ForgotPasswordPage and ResetPasswordPage cleanly', async () => {
    const user = userEvent.setup();
    const forgotFn = vi.fn().mockResolvedValue({
      message: 'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.',
    });

    render(
      <MemoryRouter>
        <ForgotPasswordPage onSubmitForgot={forgotFn} />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Email'), 'an@example.com');
    await user.click(screen.getByRole('button', { name: 'Gửi hướng dẫn đặt lại mật khẩu' }));

    await waitFor(() => expect(forgotFn).toHaveBeenCalledWith('an@example.com'));
    expect(await screen.findByText(/hướng dẫn đặt lại mật khẩu đã được gửi/i)).toBeInTheDocument();

    const resetFn = vi.fn().mockResolvedValue({ message: 'Đặt lại mật khẩu thành công' });
    render(
      <MemoryRouter initialEntries={['/reset-password?token=token1234567890abcdef']}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordHarness onSubmitReset={resetFn} />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId('reset-search')).toHaveTextContent(''));

    await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPass123');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'NewPass123');
    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }));

    await waitFor(() =>
      expect(resetFn).toHaveBeenCalledWith({
        token: 'token1234567890abcdef',
        newPassword: 'NewPass123',
      }),
    );
    expect(await screen.findByText('Đặt lại mật khẩu thành công')).toBeInTheDocument();
  });

  it('ProfilePage updates profile info and validates password confirmation on changePassword', async () => {
    const user = userEvent.setup();
    const updateFn = vi.fn().mockResolvedValue({ user: { id: 'u1' } });
    const changeFn = vi.fn().mockResolvedValue({ message: 'Đổi mật khẩu thành công' });

    render(
      <MemoryRouter>
        <ProfilePage
          initialUser={{
            id: 'u1',
            fullName: 'Nguyễn An',
            email: 'an@example.com',
            phone: '0901234567',
            role: ROLES.CUSTOMER,
            emailVerifiedAt: '2026-12-10T10:00:00Z',
            cinemaIds: [],
          }}
          onUpdateProfile={updateFn}
          onChangePassword={changeFn}
        />
      </MemoryRouter>,
    );

    const nameInput = screen.getByLabelText('Họ và tên');
    await user.clear(nameInput);
    await user.type(nameInput, 'Nguyễn Văn An');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() =>
      expect(updateFn).toHaveBeenCalledWith({
        fullName: 'Nguyễn Văn An',
        phone: '0901234567',
      }),
    );

    await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'OldPass1');
    await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPass2');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'Mismatch2');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    expect(await screen.findByText('Mật khẩu xác nhận không khớp')).toBeInTheDocument();
    expect(changeFn).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Xác nhận mật khẩu mới'));
    await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'NewPass2');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    await waitFor(() =>
      expect(changeFn).toHaveBeenCalledWith({
        currentPassword: 'OldPass1',
        newPassword: 'NewPass2',
      }),
    );
  });

  it('ProfilePage allows saving name when account has no phone number', async () => {
    const user = userEvent.setup();
    const updateFn = vi.fn().mockResolvedValue({ user: { id: 'u2' } });

    render(
      <MemoryRouter>
        <ProfilePage
          initialUser={{
            id: 'u2',
            fullName: 'Trần Nhân Viên',
            email: 'staff@example.com',
            phone: null,
            role: ROLES.STAFF,
            emailVerifiedAt: null,
            cinemaIds: [],
          }}
          onUpdateProfile={updateFn}
          onChangePassword={vi.fn()}
        />
      </MemoryRouter>,
    );

    const nameInput = screen.getByLabelText('Họ và tên');
    await user.clear(nameInput);
    await user.type(nameInput, 'Trần Nhân Viên Mới');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() =>
      expect(updateFn).toHaveBeenCalledWith({
        fullName: 'Trần Nhân Viên Mới',
        phone: null,
      }),
    );
  });

  it('AdminUsersPage lists users, prevents non-admin access, and assigns cinemas to Staff', async () => {
    const user = userEvent.setup();

    const { unmount } = render(
      <MemoryRouter>
        <AdminUsersPage currentUserOverride={{ id: 's1', role: ROLES.STAFF }} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Không có quyền truy cập')).toBeInTheDocument();
    unmount();

    const staffUser = {
      id: 'u-staff',
      fullName: 'Trần Nhân Viên',
      email: 'staff@cinema.vn',
      phone: '0902223334',
      role: ROLES.STAFF,
      isActive: true,
      cinemaIds: [],
    };

    const apiOverride = {
      fetchAdminUsers: vi.fn().mockResolvedValue({
        data: [staffUser],
        pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
      }),
      fetchAvailableCinemas: vi.fn().mockResolvedValue([
        { id: '11111111-1111-4111-8111-111111111111', name: 'CineVN Quận 1' },
        { id: '22222222-2222-4222-8222-222222222222', name: 'CineVN Thủ Đức' },
      ]),
      assignAdminUserCinemas: vi.fn().mockResolvedValue({
        data: { ...staffUser, cinemaIds: ['11111111-1111-4111-8111-111111111111'] },
      }),
      updateAdminUser: vi.fn(),
      createAdminUser: vi.fn(),
    };

    render(
      <MemoryRouter>
        <AdminUsersPage
          currentUserOverride={{ id: 'u-admin', role: ROLES.ADMIN }}
          apiOverride={apiOverride}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Trần Nhân Viên')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Gán rạp' }));
    const checkbox = await screen.findByLabelText('CineVN Quận 1');
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: 'Lưu phân công' }));

    await waitFor(() =>
      expect(apiOverride.assignAdminUserCinemas).toHaveBeenCalledWith('u-staff', [
        '11111111-1111-4111-8111-111111111111',
      ]),
    );

    await user.click(screen.getByRole('button', { name: 'Tạo người dùng' }));
    await user.type(screen.getByLabelText('Họ và tên'), 'Lê Quản Lý');
    await user.type(screen.getByLabelText('Email'), 'manager@cinema.vn');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Manager123');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    await waitFor(() =>
      expect(apiOverride.createAdminUser).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Lê Quản Lý',
          email: 'manager@cinema.vn',
          phone: null,
          role: ROLES.STAFF,
        }),
      ),
    );
  });
});
