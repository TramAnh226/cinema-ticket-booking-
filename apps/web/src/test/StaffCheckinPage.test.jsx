import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import StaffCheckinPage from '@/pages/StaffCheckinPage';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { role: 'staff' } }) }));
vi.mock('@/lib/apiClient', () => ({
  apiFetch: async () => ({
    data: [{ id: '1', startsAt: '2026-12-31T17:05:00Z', movieTitle: 'Phim', format: '2D', screenName: 'A' }],
  }),
}));

it('shows the local screening date after midnight and explains ticket eligibility', async () => {
  render(<MemoryRouter><StaffCheckinPage /></MemoryRouter>);
  expect(await screen.findByRole('option', { name: /01\/01\/2027 00:05/ })).toBeInTheDocument();
  expect(screen.getByText(/Chỉ vé đã xác nhận/)).toBeInTheDocument();
});
