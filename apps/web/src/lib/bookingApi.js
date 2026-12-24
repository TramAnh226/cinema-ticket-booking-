import { apiFetch } from './apiClient';

/**
 * Tra cứu đơn đặt vé theo mã đặt chỗ (Customer JWT hoặc Guest contact).
 */
export async function lookupBooking({ bookingCode, contact, signal, omitAuth = false } = {}) {
  const payload = {
    bookingCode: String(bookingCode || '').trim().toUpperCase(),
  };
  const trimmedContact = typeof contact === 'string' ? contact.trim() : '';
  if (trimmedContact) {
    payload.contact = trimmedContact;
  }

  const options = {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  };
  if (omitAuth) {
    options.omitAuth = true;
  }

  const res = await apiFetch('/bookings/lookup', options);
  return res?.data ?? null;
}

/**
 * Khởi tạo mới hoặc lấy lại phiên thanh toán cho đơn pending_payment còn hạn.
 */
export async function createBookingPaymentSession({ bookingId, contact, omitAuth = false } = {}) {
  const trimmedContact = typeof contact === 'string' ? contact.trim() : '';
  const options = {
    method: 'POST',
  };
  if (trimmedContact) {
    options.body = JSON.stringify({ contact: trimmedContact });
  }
  if (omitAuth) {
    options.omitAuth = true;
  }

  const res = await apiFetch(`/bookings/${bookingId}/payment-sessions`, options);
  return res?.data ?? null;
}

/**
 * Hủy đơn đặt vé theo chính sách (trước giờ chiếu tối thiểu 2 giờ).
 */
export async function cancelBooking({ bookingId, contact, reason, omitAuth = false } = {}) {
  const payload = {};
  const trimmedContact = typeof contact === 'string' ? contact.trim() : '';
  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if (trimmedContact) payload.contact = trimmedContact;
  if (trimmedReason) payload.reason = trimmedReason;

  const options = {
    method: 'POST',
  };
  if (Object.keys(payload).length > 0) {
    options.body = JSON.stringify(payload);
  }
  if (omitAuth) {
    options.omitAuth = true;
  }

  const res = await apiFetch(`/bookings/${bookingId}/cancel`, options);
  return res?.data ?? null;
}

/**
 * Danh sách lịch sử đặt vé của Customer đang đăng nhập.
 */
export async function listMyBookings({ page = 1, pageSize = 10, status, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (status && status !== 'all') {
    params.set('status', status);
  }

  return apiFetch(`/bookings/me?${params.toString()}`, { signal });
}

/**
 * Chi tiết đơn đặt vé và mã QR của Customer chủ đơn.
 */
export async function getMyBookingById(bookingId, { signal } = {}) {
  const res = await apiFetch(`/bookings/${bookingId}`, { signal });
  return res?.data ?? null;
}
