import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SeatButton } from '../components/booking/SeatButton';
import { SeatMap, SeatRow } from '../components/booking/SeatMap';

describe('SeatMap', () => {
  it('distinguishes the same seat number in different named rows', () => {
    render(
      <SeatMap>
        {['A', 'B'].map((row) => (
          <SeatRow key={row} label={row}>
            <SeatButton label={row + '1'} type="normal" state="available" />
          </SeatRow>
        ))}
      </SeatMap>,
    );
    for (const row of ['A', 'B']) {
      expect(screen.getByRole('group', { name: 'Hàng ' + row })).toContainElement(
        screen.getByRole('button', { name: 'Ghế ' + row + '1, Thường, Còn trống' }),
      );
    }
  });

  it('names seats by position, type and state and lets users toggle a selection', () => {
    const toggle = vi.fn();
    const seat = (state) => (
      <SeatMap>
        <SeatButton label="C11" type="vip" state={state} onSelect={toggle} />
      </SeatMap>
    );
    const { rerender } = render(seat('available'));
    const available = screen.getByRole('button', { name: 'Ghế C11, VIP, Còn trống' });
    expect(available).toHaveTextContent('C11');
    fireEvent.click(available);
    rerender(seat('selected'));
    const selected = screen.getByRole('button', { name: 'Ghế C11, VIP, Đang chọn', pressed: true });
    expect(selected).toHaveTextContent('C11');
    fireEvent.click(selected);
    expect(toggle).toHaveBeenCalledTimes(2);
  });

  it('prevents interaction with held and booked seats', () => {
    const toggle = vi.fn();
    render(
      <SeatMap>
        <SeatButton label="A1" type="normal" state="held" onSelect={toggle} />
        <SeatButton label="B2" type="couple" state="booked" onSelect={toggle} />
      </SeatMap>,
    );
    for (const name of ['Ghế A1, Thường, Đang giữ', 'Ghế B2, Đôi, Đã đặt']) {
      const button = screen.getByRole('button', { name });
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
    expect(toggle).not.toHaveBeenCalled();
  });

  it('distinguishes loading from an empty room', () => {
    const { rerender } = render(<SeatMap loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải');
    rerender(<SeatMap />);
    expect(screen.getByRole('status')).toHaveTextContent('Chưa có sơ đồ');
  });

  it('hides stale seats after a failure and offers retry', () => {
    const retry = vi.fn();
    render(
      <SeatMap error onRetry={retry}>
        <button>Ghế cũ</button>
      </SeatMap>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được');
    expect(screen.queryByText('Ghế cũ')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
