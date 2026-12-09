import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MovieStatusTabs } from '../components/catalog/MovieStatusTabs';

function Example() {
  const [value, setValue] = useState('now_showing');
  return <MovieStatusTabs options={[["now_showing", "Đang chiếu"], ["coming_soon", "Sắp chiếu"], ["all", "Tất cả phim"]]} value={value} onChange={setValue} />;
}

describe('MovieStatusTabs', () => {
  it('exposes the active filter and supports keyboard selection', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const showing = screen.getByRole('button', { name: 'Đang chiếu' });
    const upcoming = screen.getByRole('button', { name: 'Sắp chiếu' });
    expect(showing).toHaveAttribute('aria-pressed', 'true');
    await user.tab();
    expect(showing).toHaveFocus();
    await user.tab();
    expect(upcoming).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(upcoming).toHaveAttribute('aria-pressed', 'true');
    expect(showing).toHaveAttribute('aria-pressed', 'false');
    const all = screen.getByRole('button', { name: 'Tất cả phim' });
    await user.click(all);
    expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });
});
