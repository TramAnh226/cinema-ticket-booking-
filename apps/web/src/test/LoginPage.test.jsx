import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from '../pages/LoginPage';

describe('LoginPage component (React Testing Library)', () => {
  it('displays validation error for invalid email and displays server error', async () => {
    const user = userEvent.setup();
    const failingSubmit = vi.fn().mockRejectedValue(new Error('Sai email hoặc mật khẩu'));

    render(<LoginPage onSubmitLogin={failingSubmit} />);

    await user.type(screen.getByLabelText('Email'), 'khong-hop-le');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Email không hợp lệ')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'user@example.com');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Password1');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await waitFor(() => {
      expect(failingSubmit).toHaveBeenCalledWith({
        email: 'user@example.com',
        password: 'Password1',
      });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Sai email hoặc mật khẩu');
  });
});
