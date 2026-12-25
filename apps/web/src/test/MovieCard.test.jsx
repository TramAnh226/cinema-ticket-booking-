import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { MovieCard } from '../components/catalog/MovieCard';
import { trailerEmbedUrl } from '../lib/trailer';

const movie = {
  slug: 'dune-phan-hai', title: 'Dune: Phần Hai', status: 'now_showing',
  posterUrl: '/images/movies/dune-phan-hai.svg', ageRating: 'T16',
  durationMinutes: 166, genres: [{ name: 'Phiêu lưu' }],
  trailerUrl: 'https://www.youtube.com/watch?v=Way9Dexny3w',
};

function renderCard(overrides = {}, showStatus = false, compact = false, catalog = false) {
  render(<MemoryRouter><Routes>
    <Route path="/" element={<MovieCard movie={{ ...movie, ...overrides }} showStatus={showStatus} compact={compact} catalog={catalog} />} />
    <Route path={`/movies/${overrides.slug ?? movie.slug}`} element={<h1>Trang chi tiết phim</h1>} />
  </Routes></MemoryRouter>);
}

describe('MovieCard', () => {
  it('has one detail link and no separate CTA', () => {
    renderCard();
    const link = screen.getByRole('link', { name: `T16 ${movie.title} 166 phút` });
    expect(link).toHaveAttribute('href', '/movies/dune-phan-hai');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(link).toContainElement(screen.getByRole('heading', { name: movie.title }));
    expect(link).toContainElement(screen.getByAltText(`Áp phích phim ${movie.title}`));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByTitle(`Trailer ${movie.title}`)).not.toBeInTheDocument();
  });
  it('shows the rating but does not repeat the selected status or genres', () => {
    renderCard();
    expect(screen.getByText('T16')).toBeInTheDocument();
    expect(screen.queryByText('Đang chiếu')).not.toBeInTheDocument();
    expect(screen.queryByText('Phiêu lưu')).not.toBeInTheDocument();
  });
  it.each([['now_showing', 'Đang chiếu'], ['coming_soon', 'Sắp chiếu'], ['ended', 'Đã kết thúc']])('shows the status for %s in mixed lists', (status, label) => {
    renderCard({ status }, true);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
  it('shows the status on the poster and the release date in the catalog', () => {
    renderCard({ status: 'coming_soon', releaseDate: '2026-12-18' }, true, false, true);
    const poster = screen.getByAltText(`Áp phích phim ${movie.title}`);
    expect(poster.closest('.relative')).toContainElement(screen.getByText('Sắp chiếu'));
    expect(screen.getByRole('link')).toHaveAccessibleName(`T16 Sắp chiếu ${movie.title} Khởi chiếu 18/12/2026`);
    expect(screen.getAllByText('Sắp chiếu')).toHaveLength(1);
    expect(screen.getByText('18/12/2026')).toHaveAttribute('datetime', '2026-12-18');
  });
  it('shows the duration for a film currently showing', () => {
    renderCard();
    expect(screen.getByText('166 phút')).toBeInTheDocument();
  });
  it('shows the release date for an upcoming film', () => {
    renderCard({ status: 'coming_soon', releaseDate: '2026-12-18' });
    expect(screen.getByText('18/12/2026')).toHaveAttribute('datetime', '2026-12-18');
    expect(screen.queryByText('166 phút')).not.toBeInTheDocument();
  });
  it('renders the compact upcoming entry with one link, date and age rating', () => {
    renderCard({ status: 'coming_soon', releaseDate: '2026-12-18' }, false, true);
    const link = screen.getByRole('link', { name: `Khởi chiếu 18/12/2026 ${movie.title} T16` });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(link).toContainElement(screen.getByText('18/12/2026'));
    expect(link).toContainElement(screen.getByText('T16'));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('keeps the full movie title and navigates with the keyboard', async () => {
    const user = userEvent.setup();
    const title = 'Wildwood: Lời Tiên Tri Của Khu Rừng';
    renderCard({ title }, false, false, true);
    expect(screen.getByRole('heading', { name: title })).not.toHaveClass('line-clamp-2');
    await user.tab();
    expect(screen.getByRole('link', { name: `T16 ${title} 166 phút` })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Trang chi tiết phim' })).toBeInTheDocument();
  });
  it.each([
    ['missing', null],
    ['failed', movie.posterUrl],
  ])('keeps one title, metadata and keyboard navigation with a %s poster', async (_, posterUrl) => {
    const user = userEvent.setup();
    renderCard({ posterUrl }, true, false, true);
    if (posterUrl) fireEvent.error(screen.getByAltText(`Áp phích phim ${movie.title}`));

    const link = screen.getByRole('link');
    expect(link).toContainElement(screen.getByText('Chưa có ảnh áp phích'));
    expect(link).toHaveAccessibleName(`T16 Đang chiếu ${movie.title} 166 phút`);
    expect(link).toHaveAttribute('href', `/movies/${movie.slug}`);
    await user.tab();
    expect(link).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Trang chi tiết phim' })).toBeInTheDocument();
  });
  it('rejects unsupported or deceptive trailer URLs', () => {
    expect(trailerEmbedUrl('https://www.youtube.com.evil.example/watch?v=Way9Dexny3w')).toBeNull();
    expect(trailerEmbedUrl('javascript:alert(1)')).toBeNull();
    expect(trailerEmbedUrl('https://youtu.be/Way9Dexny3w')).toContain('/embed/Way9Dexny3w');
  });
});
