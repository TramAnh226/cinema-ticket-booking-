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

  it('maps server 422 fieldErrors on Profile, ForgotPassword, ResetPassword, and AdminUsers create modal', async () => {
    const user = userEvent.setup();
    const forgotErr = Object.assign(new Error('Dữ liệu đầu vào không hợp lệ'), {
      status: 422,
      details: { fieldErrors: { email: ['Email không tồn tại trong hệ thống'] } },
    });

    const { unmount: unmountForgot } = render(
      <MemoryRouter>
        <ForgotPasswordPage onSubmitForgot={vi.fn().mockRejectedValue(forgotErr)} />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText('Email'), 'bad@example.com');
    await user.click(screen.getByRole('button', { name: 'Gửi hướng dẫn đặt lại mật khẩu' }));
    expect(await screen.findByText('Email không tồn tại trong hệ thống')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    unmountForgot();

    const resetErr = Object.assign(new Error('Dữ liệu đầu vào không hợp lệ'), {
      status: 422,
      details: { fieldErrors: { newPassword: ['Mật khẩu quá yếu'] } },
    });
    const { unmount: unmountReset } = render(
      <MemoryRouter initialEntries={['/reset-password?token=token1234567890abcdef']}>
        <Routes>
          <Route
            path="/reset-password"
            element={<ResetPasswordHarness onSubmitReset={vi.fn().mockRejectedValue(resetErr)} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText('Mật khẩu mới'), 'ValidPass1');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'ValidPass1');
    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt lại mật khẩu' }));
    expect(await screen.findByText('Mật khẩu quá yếu')).toBeInTheDocument();
    expect(screen.getByLabelText('Mật khẩu mới')).toHaveAttribute('aria-invalid', 'true');
    unmountReset();

    const profileErr = Object.assign(new Error('Dữ liệu đầu vào không hợp lệ'), {
      status: 422,
      details: { fieldErrors: { phone: ['Số điện thoại không đúng định dạng Việt Nam'] } },
    });
    const { unmount: unmountProfile } = render(
      <MemoryRouter>
        <ProfilePage
          initialUser={{
            id: 'u1',
            fullName: 'Nguyễn An',
            email: 'an@example.com',
            phone: '0901234567',
            role: ROLES.CUSTOMER,
            emailVerifiedAt: null,
            cinemaIds: [],
          }}
          onUpdateProfile={vi.fn().mockRejectedValue(profileErr)}
          onChangePassword={vi.fn()}
        />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(
      await screen.findByText('Số điện thoại không đúng định dạng Việt Nam'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Số điện thoại')).toHaveAttribute('aria-invalid', 'true');
    unmountProfile();

    const createErr = Object.assign(new Error('Không thể tạo tài khoản mới'), {
      status: 422,
      details: { fieldErrors: { email: ['Email đã được đăng ký'] } },
    });
    const createMock = vi.fn().mockRejectedValueOnce(createErr).mockResolvedValueOnce({ data: {} });
    const fetchUsersMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            id: 'u-p1',
            fullName: 'Trang Một',
            email: 'p1@cinema.vn',
            phone: null,
            role: ROLES.STAFF,
            isActive: true,
            cinemaIds: [],
          },
        ],
        pagination: { page: 1, pageSize: 10, total: 11, totalPages: 2 },
      })
      .mockResolvedValue({
        data: [
          {
            id: 'u-p2',
            fullName: 'Trang Hai',
            email: 'p2@cinema.vn',
            phone: null,
            role: ROLES.STAFF,
            isActive: true,
            cinemaIds: [],
          },
        ],
        pagination: { page: 2, pageSize: 10, total: 11, totalPages: 2 },
      });

    let resolvePatch;
    const updateMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePatch = resolve;
        }),
    );

    render(
      <MemoryRouter>
        <AdminUsersPage
          currentUserOverride={{ id: 'u-admin', role: ROLES.ADMIN }}
          apiOverride={{
            fetchAdminUsers: fetchUsersMock,
            fetchAvailableCinemas: vi.fn().mockResolvedValue([]),
            assignAdminUserCinemas: vi.fn(),
            updateAdminUser: updateMock,
            createAdminUser: createMock,
          }}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Trang Một')).toBeInTheDocument();

    // Verify manual UUID input has accessible label when cinemas list is empty
    await user.click(screen.getByRole('button', { name: 'Gán rạp' }));
    expect(await screen.findByLabelText(/Nhập UUID cụm rạp cần phân công/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hủy' }));

    // Go to page 2 and verify row lock during PATCH
    await user.click(screen.getByRole('button', { name: 'Sau' }));
    expect(await screen.findByText('Trang Hai')).toBeInTheDocument();
    expect(fetchUsersMock).toHaveBeenCalledTimes(2);

    const roleSelect = screen.getByLabelText('Vai trò của Trang Hai');
    const lockBtn = screen.getByRole('button', { name: 'Khóa' });
    await user.click(lockBtn);
    expect(lockBtn).toBeDisabled();
    expect(roleSelect).toBeDisabled();
    resolvePatch({
      data: {
        id: 'u-p2',
        fullName: 'Trang Hai',
        email: 'p2@cinema.vn',
        phone: null,
        role: ROLES.STAFF,
        isActive: false,
        cinemaIds: [],
      },
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Mở khóa' })).not.toBeDisabled(),
    );

    // Create modal: 422 maps fieldErrors + inline alert; succeeding on page 2 reloads page 1 once
    await user.click(screen.getByRole('button', { name: 'Tạo người dùng' }));
    await user.type(screen.getByLabelText('Họ và tên'), 'Lê Mới');
    await user.type(screen.getByLabelText('Email'), 'dup@cinema.vn');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Secret123');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tạo tài khoản mới');
    expect(await screen.findByText('Email đã được đăng ký')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');

    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    await waitFor(() => expect(createMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(fetchUsersMock).toHaveBeenCalledTimes(3));
    expect(fetchUsersMock).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
  });
});
