import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import MovieTable from '../components/admin/catalog/MovieTable';
import { TrailerButton } from '../components/catalog/TrailerButton';

const movie = {
  id: 'movie-1',
  title: 'Phim mẫu',
  trailerUrl: 'https://youtu.be/Way9Dexny3w',
  status: 'now_showing',
  durationMinutes: 90,
  genres: [],
};
const triggerName = `Xem trailer ${movie.title}`;
const playerTitle = `Trailer ${movie.title}`;

it.each(['hover', 'focus'])('keeps the player unmounted on %s until activation', async (intent) => {
  const user = userEvent.setup();
  render(<TrailerButton movie={movie} />);
  const trigger = screen.getByRole('button', { name: triggerName });
  if (intent === 'hover') await user.hover(trigger);
  else await user.tab();
  expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByTitle(playerTitle)).toBeNull();

  if (intent === 'hover') await user.click(trigger);
  else await user.keyboard(' ');
  const dialog = await screen.findByRole('dialog', { name: `Trailer — ${movie.title}` });
  expect(dialog).toHaveAccessibleDescription('Trình phát trailer phim trong trang.');
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(within(dialog).getByTitle(playerTitle)).toBeInTheDocument();
  const close = within(dialog).getByRole('button', { name: 'Đóng' });
  await waitFor(() => expect(close).toHaveFocus());
  await user.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByTitle(playerTitle)).toBeNull();

  await user.keyboard('{Enter}');
  await user.click(await screen.findByRole('button', { name: 'Đóng' }));
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.queryByTitle(playerTitle)).toBeNull();
});

it('closes only the trailer and restores focus inside the admin movie details', async () => {
  const user = userEvent.setup();
  render(<MemoryRouter><MovieTable movies={[movie]} /></MemoryRouter>);
  const details = screen.getByRole('button', { name: `Xem chi tiết ${movie.title}` });
  await user.click(details);
  const trigger = screen.getByRole('button', { name: triggerName });
  await user.click(trigger);
  await screen.findByTitle(playerTitle);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.getByRole('dialog', { name: movie.title })).toBeInTheDocument();
  expect(screen.queryByTitle(playerTitle)).toBeNull();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(details).toHaveFocus());
});

it('does not offer a player for an unsupported URL', () => {
  render(<TrailerButton movie={{ ...movie, trailerUrl: 'https://example.org/video' }} />);
  expect(screen.queryByRole('button')).toBeNull();
});
