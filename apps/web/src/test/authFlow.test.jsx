import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../contexts/AuthContext';
import { apiFetch, getInMemoryAccessToken } from '../lib/apiClient';
import RegisterPage from '../pages/RegisterPage';
import VerifyEmailPage from '../pages/VerifyEmailPage';

function AuthConsumerProbe() {
  const { user, isAuthenticated, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="auth-state">{isAuthenticated ? user.email : 'guest'}</span>
      <button
        type="button"
        onClick={() => login({ email: 'tramanh@example.com', password: 'Password1' })}
      >
        DoLogin
      </button>
      <button type="button" onClick={() => logout()}>
        DoLogout
      </button>
      <button type="button" onClick={() => apiFetch('/auth/me')}>
        CallProtected
      </button>
    </div>
  );
}

describe('Auth FE pages & RAM token auto-refresh flow', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('validates RegisterPage confirmPassword and submits payload without confirmPassword', async () => {
    const user = userEvent.setup();
    const submitFn = vi.fn().mockResolvedValue({ message: 'OK' });

    render(
      <MemoryRouter>
        <RegisterPage onSubmitRegister={submitFn} />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Họ và tên'), 'Nguyễn Trâm Anh');
    await user.type(screen.getByLabelText('Email'), 'tramanh@example.com');
    await user.type(screen.getByLabelText('Số điện thoại'), '0901234567');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Password1');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu'), 'KhacMatKhau1');
    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));

    expect(await screen.findByText('Mật khẩu xác nhận không khớp')).toBeInTheDocument();
    expect(submitFn).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Xác nhận mật khẩu'));
    await user.type(screen.getByLabelText('Xác nhận mật khẩu'), 'Password1');
    await user.click(screen.getByRole('button', { name: 'Đăng ký tài khoản' }));

    await waitFor(() => {
      expect(submitFn).toHaveBeenCalledWith({
        fullName: 'Nguyễn Trâm Anh',
        email: 'tramanh@example.com',
        phone: '0901234567',
        password: 'Password1',
      });
    });

    expect(await screen.findByText('Kiểm tra email xác thực')).toBeInTheDocument();
  });

  it('auto-verifies email token from URL query param on VerifyEmailPage', async () => {
    const verifyFn = vi.fn().mockResolvedValue({ message: 'Xác thực email thành công' });

    render(
      <MemoryRouter initialEntries={['/verify-email?token=abcdef1234567890abcdef']}>
        <Routes>
          <Route path="/verify-email" element={<VerifyEmailPage onVerifyEmail={verifyFn} />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(verifyFn).toHaveBeenCalledWith('abcdef1234567890abcdef');
    });
    expect(await screen.findByText('Xác thực email thành công')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đăng nhập ngay' })).toHaveAttribute('href', '/login');
  });

  it('keeps JWT in RAM only (never storage) and auto-refreshes on 401', async () => {
    const user = userEvent.setup();
    let meCalls = 0;

    const fetchMock = vi.fn(async (url) => {
      if (url.endsWith('/auth/login')) {
        return new Response(
          JSON.stringify({
            accessToken: 'token-initial',
            user: { id: 'u1', email: 'tramanh@example.com', role: 'customer' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.endsWith('/auth/me')) {
        meCalls += 1;
        if (meCalls === 1) {
          return new Response(JSON.stringify({ error: { message: 'Expired' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ user: { id: 'u1', email: 'tramanh@example.com', role: 'customer' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.endsWith('/auth/refresh')) {
        return new Response(
          JSON.stringify({
            accessToken: 'token-refreshed',
            user: { id: 'u1', email: 'tramanh@example.com', role: 'customer' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify({ message: 'OK' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider skipInitialRefresh>
        <AuthConsumerProbe />
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'DoLogin' }));
    await waitFor(() => expect(screen.getByTestId('auth-state')).toHaveTextContent('tramanh@example.com'));
    expect(getInMemoryAccessToken()).toBe('token-initial');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    await user.click(screen.getByRole('button', { name: 'CallProtected' }));
    await waitFor(() => expect(getInMemoryAccessToken()).toBe('token-refreshed'));
    expect(meCalls).toBe(2);

    await user.click(screen.getByRole('button', { name: 'DoLogout' }));
    await waitFor(() => expect(screen.getByTestId('auth-state')).toHaveTextContent('guest'));
    expect(getInMemoryAccessToken()).toBeNull();
  });
});
