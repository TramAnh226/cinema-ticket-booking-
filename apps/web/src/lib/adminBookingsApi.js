import { apiFetch } from '@/lib/apiClient';

export const PAYMENT_SESSION_STATUS_LABELS = {
  pending: 'Đang chờ thanh toán',
  succeeded: 'Đã thanh toán',
  failed: 'Thanh toán thất bại',
  expired: 'Phiên thanh toán hết hạn',
};

export function getPaymentSessionStatusLabel(status) {
  if (!status) return 'Chưa tạo phiên thanh toán';
  return PAYMENT_SESSION_STATUS_LABELS[status] || status;
}

export async function fetchAllAdminCinemas() {
  const items = [];
  let page = 1;
  let totalPages = 1;
  const maxPages = 50;

  while (page <= totalPages && page <= maxPages) {
    const resp = await apiFetch(`/cinemas?page=${page}&pageSize=100`);
    const rows = resp?.data ?? [];
    items.push(...rows);

    const reportedTotalPages = Number(resp?.pagination?.totalPages ?? 1);
    if (!Number.isFinite(reportedTotalPages) || reportedTotalPages <= page || rows.length === 0) {
      break;
    }
    totalPages = reportedTotalPages;
    page += 1;
  }

  return items;
}

export function fetchAdminBookings({
  page = 1,
  pageSize = 10,
  status = '',
  cinemaId = '',
  showtimeId = '',
  q = '',
  from = '',
  to = '',
} = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  if (status && status !== 'all') params.set('status', status);
  if (cinemaId) params.set('cinemaId', cinemaId);
  if (showtimeId) params.set('showtimeId', showtimeId);
  if (q && q.trim()) params.set('q', q.trim());
  if (from) params.set('from', from);
  if (to) params.set('to', to);

  return apiFetch(`/admin/bookings?${params.toString()}`);
}

export function fetchAdminBookingDetail(bookingId) {
  return apiFetch(`/admin/bookings/${bookingId}`);
}

export function cancelAdminBooking({ bookingId, reason }) {
  return apiFetch(`/admin/bookings/${bookingId}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function getAdminBookingErrorMessage(err, fallback = 'Không thể xử lý yêu cầu đặt chỗ') {
  if (!err) return fallback;
  if (err.status === 429 || err.code === 'RATE_LIMITED') {
    if (typeof err.retryAfter === 'number' && err.retryAfter > 0) {
      return `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${err.retryAfter} giây.`;
    }
    return err.message || 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.';
  }
  if (err.code === 'PAYMENT_SESSION_ACTIVE') {
    return err.message || 'Đơn đang có phiên thanh toán hoạt động, chưa thể hủy lúc này.';
  }
  if (err.code === 'SHOWTIME_ALREADY_STARTED') {
    return err.message || 'Suất chiếu đã bắt đầu, không thể hủy đơn đặt chỗ.';
  }
  if (err.code === 'BOOKING_NOT_CANCELLABLE') {
    return err.message || 'Trạng thái đơn hiện tại không cho phép hủy.';
  }
  if (err.code === 'BOOKING_NOT_FOUND' || err.status === 404) {
    return err.message || 'Không tìm thấy đơn đặt chỗ trong phạm vi quản lý.';
  }
  if (err.status === 403) {
    return err.message || 'Bạn không có quyền thực hiện thao tác này.';
  }
  if (err.status === 401) {
    return err.message || 'Phiên đăng nhập đã hết hạn.';
  }
  return err.message || fallback;
}
