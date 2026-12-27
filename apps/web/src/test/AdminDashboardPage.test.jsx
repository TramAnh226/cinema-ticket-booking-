import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminDashboardPage from '@/pages/AdminDashboardPage';
import { fetchAdminAnalytics } from '@/lib/adminAnalyticsApi';

vi.mock('@/lib/adminAnalyticsApi', () => ({ fetchAdminAnalytics: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'a', role: 'admin' } }) }));

const sample = {
  totals: { revenue: 175000, bookings: 3, tickets: 5, occupancyRate: 25 },
  daily: [{ date: '2026-12-24', revenue: 175000, tickets: 5, occupancyRate: 25 }],
  movies: [{ label: 'Phim mẫu', revenue: 175000, tickets: 5, occupancyRate: 25 }],
  cinemas: [{ label: 'Cụm rạp mẫu', revenue: 175000, tickets: 5, occupancyRate: 25 }],
};

describe('AdminDashboardPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    fetchAdminAnalytics.mockReset();
  });

  it('uses Vietnam days across New Year and stops loading for reversed dates', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T17:01:00Z'));
    fetchAdminAnalytics.mockReturnValue(new Promise(() => {}));
    const client = new QueryClient();
    render(<MemoryRouter><QueryClientProvider client={client}><AdminDashboardPage /></QueryClientProvider></MemoryRouter>);
    expect(fetchAdminAnalytics).toHaveBeenCalledWith({
      from: '2026-12-03T00:00:00+07:00', to: '2027-01-02T00:00:00+07:00',
    });
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2027-01-02' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(fetchAdminAnalytics).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2027-01-01' } });
    expect(fetchAdminAnalytics).toHaveBeenLastCalledWith({
      from: '2027-01-01T00:00:00+07:00', to: '2027-01-02T00:00:00+07:00',
    });
  });

  it('shows KPI values and charts for the selected date range', async () => {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
      unobserve() {}
    });
    fetchAdminAnalytics.mockResolvedValue({ data: sample });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<MemoryRouter><QueryClientProvider client={client}><AdminDashboardPage /></QueryClientProvider></MemoryRouter>);

    expect(await screen.findByText('Dashboard thống kê')).toBeInTheDocument();
    expect(await screen.findByText(/175\.000\s*₫/)).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText('Doanh thu theo ngày')).toBeInTheDocument();
    expect(screen.getByText('Số vé bán theo ngày')).toBeInTheDocument();
    expect(screen.getByText('Số vé bán theo phim')).toBeInTheDocument();
    expect(screen.getByText('Tỉ lệ lấp đầy theo phim')).toBeInTheDocument();
    expect(screen.getByText('Số vé bán theo cụm rạp')).toBeInTheDocument();
    expect(screen.getByText('Tỉ lệ lấp đầy theo cụm rạp')).toBeInTheDocument();
  });
});
