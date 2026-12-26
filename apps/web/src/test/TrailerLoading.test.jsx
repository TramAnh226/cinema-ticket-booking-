import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { TrailerButton } from '../components/catalog/TrailerButton';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog';

let finish;
const download = new Promise((resolve) => { finish = resolve; });
vi.mock('../components/catalog/TrailerDialog', async () => {
  await download;
  return { TrailerDialog: ({ open }) => open ? <div role="dialog">Trailer</div> : null };
});

it('cancels a pending trailer on Escape or Tab without dismissing its parent or stealing focus', async () => {
  const user = userEvent.setup();
  render(
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>Chi tiết phim</DialogTitle>
        <DialogDescription>Thông tin phim</DialogDescription>
        <TrailerButton movie={{ title: 'Phim mẫu', trailerUrl: 'https://youtu.be/Way9Dexny3w' }} />
        <button>Tiếp theo</button>
      </DialogContent>
    </Dialog>,
  );
  const trigger = screen.getByRole('button', { name: /Xem trailer/ });
  await user.click(trigger);
  expect(trigger).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('Đang tải');
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-busy', 'false');

  await user.keyboard('{Enter}');
  await user.tab();
  await act(async () => {
    finish();
    await vi.dynamicImportSettled();
  });
  expect(screen.getByRole('button', { name: 'Tiếp theo' })).toHaveFocus();
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Chi tiết phim');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
});
