import { apiFetch } from './apiClient';

export async function fetchAdminUsers({ page = 1, pageSize = 20, q = '', role = '', isActive = '' } = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  if (q.trim()) params.set('q', q.trim());
  if (role) params.set('role', role);
  if (isActive !== '') params.set('isActive', String(isActive));

  return apiFetch(`/admin/users?${params.toString()}`);
}

export async function createAdminUser(payload) {
  return apiFetch('/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminUser(userId, payload) {
  return apiFetch(`/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function assignAdminUserCinemas(userId, cinemaIds) {
  return apiFetch(`/admin/users/${encodeURIComponent(userId)}/cinemas`, {
    method: 'PUT',
    body: JSON.stringify({ cinemaIds }),
  });
}

export async function fetchAvailableCinemas() {
  try {
    const res = await apiFetch('/cinemas?pageSize=100');
    return Array.isArray(res?.data) ? res.data : [];
  } catch {
    return [];
  }
}
