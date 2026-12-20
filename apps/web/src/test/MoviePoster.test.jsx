import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MoviePoster } from '../components/MoviePoster';

describe('MoviePoster component', () => {
  it('renders a placeholder when no poster is available', () => {
    render(<MoviePoster title="Phim mẫu" posterUrl={null} />);
    expect(
      screen.getByRole('img', { name: 'Chưa có ảnh áp phích cho Phim mẫu' }),
    ).not.toHaveAttribute('src');
  });
  it('renders valid posters with alt text, dimensions and lazy loading', () => {
    render(<MoviePoster title="Phim mẫu" posterUrl="/images/movies/phim-mau.webp" />);
    const image = screen.getByRole('img');
    expect(image).toHaveAttribute('width', '400');
    expect(image).toHaveAttribute('height', '600');
    expect(image).toHaveAttribute('alt', 'Áp phích phim Phim mẫu');
    expect(image).toHaveAttribute('loading', 'lazy');
  });
  it('keeps lazy loading when replacing a failed poster', () => {
    const { rerender } = render(<MoviePoster title="Phim mẫu" posterUrl="/images/movies/a.webp" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('img')).not.toHaveAttribute('src');
    rerender(<MoviePoster title="Phim mẫu" posterUrl="/images/movies/b.webp" />);
    expect(screen.getByRole('img')).toHaveAttribute('src', '/images/movies/b.webp');
    expect(screen.getByRole('img')).toHaveAttribute('loading', 'lazy');
  });
  it('rejects poster paths outside the allowed path format', () => {
    const url =
      'https://res.cloudinary.com/x9plhzeb/image/upload/v123/cinema/posters/00000000-0000-4000-8000-000000000001.webp';
    const { rerender } = render(<MoviePoster title="Phim mẫu" posterUrl={url} />);
    expect(screen.getByRole('img')).toHaveAttribute('src', url);
    expect(screen.getByRole('img')).toHaveAttribute('loading', 'lazy');
    rerender(<MoviePoster title="Phim mẫu" posterUrl={url.replace('x9plhzeb', 'other')} />);
    expect(screen.getByRole('img')).not.toHaveAttribute('src');
    rerender(<MoviePoster title="Phim mẫu" posterUrl="/images/movies/../private.png" />);
    expect(screen.getByRole('img')).not.toHaveAttribute('src');
  });
});
