import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../lib/apiClient';
import HomePage from '../pages/HomePage';

vi.mock('../lib/apiClient', () => ({ apiFetch: vi.fn() }));

describe('Featured movie', () => {
  it.each([
    ['missing', null],
    ['failed', '/images/movies/dune-phan-hai.svg'],
  ])('keeps the active detail link accessible with a %s poster and after switching movies', async (_, posterUrl) => {
    const user = userEvent.setup();
    const movies = [
      { id: '1', slug: 'dune-phan-hai', title: 'Dune: Phần Hai', posterUrl },
      { id: '2', slug: 'con-mat-thu-ba', title: 'Con Mắt Thứ Ba', posterUrl: '/images/movies/con-mat-thu-ba.svg' },
    ].map((movie) => ({ ...movie, status: 'now_showing', durationMinutes: 120, genres: [] }));
    apiFetch.mockImplementation(async (path) => ({
      data: path.includes('status=now_showing') ? movies : [],
    }));
    const router = createMemoryRouter([
      { path: '/', element: <HomePage /> },
      { path: '/movies/:slug', element: <h1>Chi tiết phim</h1> },
    ]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    const hero = within(await screen.findByRole('region', { name: 'Phim nổi bật' }));
    if (posterUrl) fireEvent.error(hero.getByAltText('Áp phích phim Dune: Phần Hai'));
    const fallbackName = 'Chưa có ảnh áp phích cho Dune: Phần Hai Xem chi tiết phim';
    const link = hero.getByRole('link', { name: fallbackName });
    expect(link).toContainElement(hero.getByText('Chưa có ảnh áp phích'));
    expect(link).toHaveAttribute('href', '/movies/dune-phan-hai');

    await user.click(hero.getByRole('button', { name: 'Phim nổi bật tiếp theo' }));
    const next = hero.getByRole('link', { name: 'Áp phích phim Con Mắt Thứ Ba Xem chi tiết phim' });
    expect(next).toHaveAttribute('href', '/movies/con-mat-thu-ba');
    const poster = within(next).getByAltText('Áp phích phim Con Mắt Thứ Ba');
    expect(poster).toHaveAttribute('width', '400');
    expect(poster).toHaveAttribute('height', '600');
    expect(poster).toHaveAttribute('loading', 'lazy');

    await user.click(hero.getByRole('button', { name: 'Phim nổi bật trước' }));
    const current = hero.getByRole('link', { name: fallbackName });
    current.focus();
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe('/movies/dune-phan-hai');
  });
});
