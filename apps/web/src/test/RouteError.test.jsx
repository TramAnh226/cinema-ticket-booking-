import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it } from 'vitest';
import RouteError from '@/routes/RouteError';

it.each([
  ['/missing', '404 · Không tìm thấy trang'],
  ['/broken', 'Không thể hiển thị trang'],
])('renders Vietnamese recovery options for %s', async (path, heading) => {
  const router = createMemoryRouter([{
    path: '/',
    ErrorBoundary: RouteError,
    children: [{
      path: 'broken',
      loader: () => { throw new Error('Internal failure'); },
      element: <p>OK</p>,
    }],
  }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/');
  expect(screen.queryByText(/Internal failure/)).not.toBeInTheDocument();
  expect(Boolean(screen.queryByRole('button', { name: 'Tải lại trang' }))).toBe(path === '/broken');
});
