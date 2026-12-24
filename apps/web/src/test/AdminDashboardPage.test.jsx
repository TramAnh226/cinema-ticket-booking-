import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminDashboardPage from '@/pages/AdminDashboardPage';
import { fetchAdminAnalytics } from '@/lib/adminAnalyticsApi';

vi.mock('@/lib/adminAnalyticsApi', () => ({ fetchAdminAnalytics: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'a', role: 'admin' } }) }));

const sample = {
  totals: { revenue: 175000, bookings: 3, tickets: 5, occupancyRate: 25 },
  daily: [{ date: '2026-12-24', revenue: 175000, occupancyRate: 25 }],
  movies: [],
  cinemas: [],
};

describe('AdminDashboardPage', () => {
  afterEach(() => vi.unstubAllGlobals());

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
  });
});
