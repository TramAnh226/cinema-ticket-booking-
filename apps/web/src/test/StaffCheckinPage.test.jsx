import userEvent from '@testing-library/user-event';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StaffCheckinPage from '@/pages/StaffCheckinPage';
import { apiFetch } from '@/lib/apiClient';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { role: 'staff' } }) }));
vi.mock('@/lib/apiClient', () => ({ apiFetch: vi.fn() }));

const showtime = {
  id: 'showtime-1',
  startsAt: '2026-12-31T17:05:00Z',
  movieTitle: 'Phim',
  format: '2D',
  screenName: 'A',
};

const checkinResponse = {
  bookingCode: 'DEMO0001',
  seats: ['A1'],
  showtime: {
    id: showtime.id,
    movieTitle: 'Phim',
    cinemaName: 'Rạp Trung tâm',
    screenName: 'A',
    startsAt: showtime.startsAt,
  },
};

const audienceResponse = {
  showtime: {
    id: showtime.id,
    movieTitle: 'Phim',
    cinemaName: 'Rạp Trung tâm',
    screenName: 'A',
    startsAt: showtime.startsAt,
    format: '2D',
  },
  audience: [{
    bookingId: 'booking-1',
    bookingCode: 'DEMO0001',
    customerName: 'Nguyễn An',
    status: 'confirmed',
    checkedInAt: null,
    seats: ['A1'],
  }],
};

function renderPage() {
  return render(<MemoryRouter><StaffCheckinPage /></MemoryRouter>);
}

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockResolvedValue({ data: [showtime] });
});

describe('StaffCheckinPage', () => {
  it('shows the local screening date after midnight and explains ticket eligibility', async () => {
    renderPage();
    expect(await screen.findByRole('option', { name: /01\/01\/2027 00:05/ })).toBeInTheDocument();
    expect(screen.getByText(/Chỉ vé đã xác nhận/)).toBeInTheDocument();
  });

  it('checks in a valid booking', async () => {
    const user = userEvent.setup();
    apiFetch.mockImplementation((path) => path === '/staff/showtimes'
      ? Promise.resolve({ data: [showtime] })
      : Promise.resolve({ data: checkinResponse }));

    renderPage();
    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'demo0001');
    await user.click(screen.getByRole('button', { name: 'Xác nhận vé' }));

    expect(await screen.findByRole('status')).toHaveTextContent('DEMO0001');
    expect(apiFetch).toHaveBeenCalledWith('/staff/bookings/check-in', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ bookingCode: 'DEMO0001' }),
    }));
  });

  it('shows the bookingCode field error from a 422 validation response', async () => {
    const user = userEvent.setup();
    apiFetch.mockImplementation((path) => path === '/staff/showtimes'
      ? Promise.resolve({ data: [showtime] })
      : Promise.reject({
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu không hợp lệ',
        details: { fieldErrors: { bookingCode: ['Mã đặt chỗ không hợp lệ'] } },
      }));

    renderPage();
    const input = screen.getByLabelText('Mã đặt chỗ');
    await user.type(input, 'bad-code');
    await user.click(screen.getByRole('button', { name: 'Xác nhận vé' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Mã đặt chỗ không hợp lệ');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'booking-code-error');
  });

  it.each([
    [404, 'Không tìm thấy đơn đặt chỗ'],
    [409, 'Vé đã được sử dụng'],
  ])('shows the API message for %s check-in errors', async (_status, message) => {
    const user = userEvent.setup();
    apiFetch.mockImplementation((path) => path === '/staff/showtimes'
      ? Promise.resolve({ data: [showtime] })
      : Promise.reject({ status: _status, message }));

    renderPage();
    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'demo0001');
    await user.click(screen.getByRole('button', { name: 'Xác nhận vé' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('disables the check-in button while the request is pending', async () => {
    const user = userEvent.setup();
    let resolveCheckin;
    const pendingCheckin = new Promise((resolve) => { resolveCheckin = resolve; });
    apiFetch.mockImplementation((path) => path === '/staff/showtimes'
      ? Promise.resolve({ data: [showtime] })
      : pendingCheckin);

    renderPage();
    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'demo0001');
    const submitButton = screen.getByRole('button', { name: 'Xác nhận vé' });
    await user.click(submitButton);
    expect(submitButton).toBeDisabled();

    resolveCheckin({ data: checkinResponse });
    await screen.findByRole('status');
    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'demo0001');
    await waitFor(() => expect(submitButton).not.toBeDisabled());
  });

  it('loads and displays the audience for a selected showtime', async () => {
    const user = userEvent.setup();
    let resolveAudience;
    const pendingAudience = new Promise((resolve) => { resolveAudience = resolve; });
    apiFetch.mockImplementation((path) => {
      if (path === '/staff/showtimes') return Promise.resolve({ data: [showtime] });
      return pendingAudience;
    });

    renderPage();
    await screen.findByRole('option', { name: /01\/01\/2027 00:05/ });
    await user.selectOptions(screen.getByLabelText('Suất chiếu'), showtime.id);
    const loadButton = screen.getByRole('button', { name: 'Tải danh sách khán giả' });
    await user.click(loadButton);
    expect(loadButton).toBeDisabled();

    resolveAudience({ data: audienceResponse });
    expect(await screen.findByText('Nguyễn An')).toBeInTheDocument();
    expect(loadButton).not.toBeDisabled();
  });
});
