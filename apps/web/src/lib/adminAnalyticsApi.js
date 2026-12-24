import { apiFetch } from './apiClient';

export function fetchAdminAnalytics({ from, to }) {
  const query = new URLSearchParams({ from, to });
  return apiFetch(`/admin/analytics/dashboard?${query.toString()}`);
}
