import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MovieListSkeleton } from '../components/catalog/CatalogSkeletons';
import { HomeSkeleton } from '../components/catalog/HomeSkeleton';
import { MOVIE_PAGE_SIZE } from '../lib/movieConstants';

// LazyPages imports both fallbacks before the route modules load.
vi.mock('../components/catalog/MovieCard', () => {
  throw new Error('Route fallbacks must not import MovieCard');
});
vi.mock('../lib/movieFilters', () => {
  throw new Error('Route fallbacks must not import movieFilters');
});

it.each([
  [HomeSkeleton, 'Đang tải trang chủ', 8],
  [MovieListSkeleton, 'Đang tải danh sách phim', MOVIE_PAGE_SIZE],
])('reserves space for movies in %s with one accessible status', (Fallback, label, count) => {
  render(<Fallback />);
  const status = screen.getByRole('status');
  expect(status).toHaveAccessibleName(label);
  expect(within(status).getAllByRole('article', { hidden: true })).toHaveLength(count);
  expect(within(status).queryByRole('article')).toBeNull();
});
