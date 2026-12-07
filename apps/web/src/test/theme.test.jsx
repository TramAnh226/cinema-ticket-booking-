import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider } from '../contexts/ThemeContext';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RootLayout } from '../layouts/RootLayout';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.classList.remove('light', 'dark');
  vi.unstubAllGlobals();
});

it('falls back to dark for an invalid saved preference', () => {
  localStorage.setItem('cinema-theme', 'invalid');
  renderLayout();
  expect(document.documentElement).toHaveClass('dark');
  expect(localStorage.getItem('cinema-theme')).toBe('dark');
});

it('still switches themes when browser storage is blocked', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('Storage blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage blocked');
  });
  const user = userEvent.setup();
  renderLayout();
  expect(document.documentElement).toHaveClass('dark');
  await user.click(screen.getByRole('button', { name: 'Chuyển sang giao diện sáng' }));
  expect(document.documentElement).toHaveClass('light');
});

function renderLayout() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <RootLayout />
      </MemoryRouter>
    </ThemeProvider>,
  );
}

it('switches dark/light with the keyboard and restores the saved choice after remount', async () => {
  const user = userEvent.setup();
  const view = renderLayout();
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
  const toggle = screen.getByRole('button', { name: 'Chuyển sang giao diện sáng' });
  toggle.focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(document.documentElement).toHaveClass('light'));
  expect(localStorage.getItem('cinema-theme')).toBe('light');
  expect(screen.getByRole('button', { name: 'Chuyển sang giao diện tối' })).toHaveFocus();

  view.unmount();
  renderLayout();
  await waitFor(() => expect(document.documentElement).toHaveClass('light'));
  await user.click(screen.getByRole('button', { name: 'Chuyển sang giao diện tối' }));
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
  expect(localStorage.getItem('cinema-theme')).toBe('dark');
});
