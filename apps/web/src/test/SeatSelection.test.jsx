import { MAX_SEATS_PER_BOOKING } from '@cinema/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SeatMap } from '../components/booking/SeatMap';
import { BookingSeat, SeatSelectionSummary } from '../components/booking/SeatSelection';
import { BookingProvider, useBooking } from '../contexts/BookingContext';

function ChangeShowtime() {
  const { dispatch } = useBooking();
  return (
    <button onClick={() => dispatch({ type: 'INIT_SHOWTIME', payload: { showtimeId: 'next' } })}>
      Đổi suất
    </button>
  );
}

function setup(statuses) {
  const user = userEvent.setup();
  render(
    <BookingProvider>
      <SeatSelectionSummary />
      <SeatMap>
        {statuses.map((status, i) => (
          <BookingSeat
            key={i}
            status={status}
            seat={{ id: 'seat-' + i, label: 'A' + (i + 1), number: i + 1, type: 'normal' }}
          />
        ))}
      </SeatMap>
      <ChangeShowtime />
    </BookingProvider>,
  );
  const buttons = within(screen.getByRole('region', { name: 'Sơ đồ ghế' })).getAllByRole('button');
  return { user, buttons, summary: screen.getByRole('status') };
}

describe('Seat selection with BookingProvider', () => {
  it('syncs Enter and Space with the summary, skipping unavailable seats on Tab', async () => {
    const { user, buttons, summary } = setup(['available', 'held', 'booked', 'available']);
    await user.tab();
    expect(buttons[0]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(within(summary).getByText('A1')).toBeInTheDocument();
    await user.tab();
    expect(buttons[3]).toHaveFocus();
    await user.keyboard(' ');
    expect(within(summary).getByText('A4')).toBeInTheDocument();
    await user.keyboard(' ');
    expect(buttons[3]).toHaveAttribute('aria-pressed', 'false');
    expect(within(summary).queryByText('A4')).not.toBeInTheDocument();
    expect(within(summary).getByText('A1')).toBeInTheDocument();
  });

  it('allows deselection at the limit and re-enables other seats immediately', async () => {
    const { user, buttons, summary } = setup(Array(MAX_SEATS_PER_BOOKING + 1).fill('available'));
    for (const button of buttons.slice(0, -1)) await user.click(button);
    expect(summary).toHaveTextContent('Đã đạt giới hạn');
    expect(buttons.at(-1)).toBeDisabled();
    await user.click(buttons[0]);
    expect(buttons.at(-1)).toBeEnabled();
    expect(summary).not.toHaveTextContent('Đã đạt giới hạn');
  });

  it('clears both views when the existing reducer initializes a different showtime', async () => {
    const { user, buttons, summary } = setup(['available']);
    await user.click(buttons[0]);
    expect(summary).toHaveTextContent('A1');
    await user.click(screen.getByRole('button', { name: 'Đổi suất' }));
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(summary).toHaveTextContent('Chọn ghế còn trống');
  });
});
