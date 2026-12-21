import { BOOKING_STATUSES, SEAT_TYPES } from '@cinema/shared';

export const BOOKING_STATUS_META = {
  [BOOKING_STATUSES.PENDING_PAYMENT]: {
    label: 'Chờ thanh toán',
    badgeClass:
      'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300',
    noticeTitle: 'Đang chờ xác nhận thanh toán',
    noticeDescription:
      'Trạng thái được đồng bộ trực tiếp từ hệ thống. Nếu bạn vừa thanh toán xong, vui lòng đợi vài giây rồi bấm "Làm mới trạng thái".',
  },
  [BOOKING_STATUSES.CONFIRMED]: {
    label: 'Đã xác nhận',
    badgeClass:
      'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300',
  },
  [BOOKING_STATUSES.CHECKED_IN]: {
    label: 'Đã soát vé',
    badgeClass:
      'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/15 dark:text-sky-300',
  },
  [BOOKING_STATUSES.CANCELLED]: {
    label: 'Đã hủy',
    badgeClass:
      'border-destructive/40 bg-destructive/15 text-destructive dark:border-destructive/40 dark:bg-destructive/20',
  },
  [BOOKING_STATUSES.EXPIRED]: {
    label: 'Hết hạn',
    badgeClass: 'border-border bg-muted text-muted-foreground',
  },
};

export const BOOKING_STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: BOOKING_STATUSES.CONFIRMED, label: 'Đã xác nhận' },
  { value: BOOKING_STATUSES.PENDING_PAYMENT, label: 'Chờ thanh toán' },
  { value: BOOKING_STATUSES.CHECKED_IN, label: 'Đã soát vé' },
  { value: BOOKING_STATUSES.CANCELLED, label: 'Đã hủy' },
  { value: BOOKING_STATUSES.EXPIRED, label: 'Hết hạn' },
];

export const SEAT_TYPE_LABELS = {
  [SEAT_TYPES.NORMAL]: 'Ghế thường',
  [SEAT_TYPES.VIP]: 'Ghế VIP',
  [SEAT_TYPES.COUPLE]: 'Ghế đôi',
};

export function formatBookingError(err) {
  if (!err) return 'Đã xảy ra lỗi, vui lòng thử lại.';

  if (err.status === 429 || err.code === 'RATE_LIMITED') {
    if (typeof err.retryAfter === 'number' && err.retryAfter > 0) {
      return `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${err.retryAfter} giây.`;
    }
    return err.message || 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.';
  }

  if (err.code === 'BOOKING_NOT_FOUND' || err.status === 404) {
    return 'Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ hoặc thông tin liên hệ.';
  }

  if (err.code === 'CANCEL_WINDOW_CLOSED') {
    return err.message || 'Không thể hủy vé vì đã quá thời hạn hủy (trước giờ chiếu tối thiểu 2 giờ).';
  }

  if (err.code === 'BOOKING_ALREADY_CANCELLED') {
    return err.message || 'Đơn đặt vé này đã được hủy trước đó.';
  }

  if (err.code === 'BOOKING_EXPIRED') {
    return err.message || 'Đơn đặt vé đã hết hạn thanh toán.';
  }

  return err.message || 'Đã xảy ra lỗi, vui lòng thử lại.';
}

export function isMaskedCustomerInfo(customer) {
  if (!customer) return false;
  return (
    String(customer.email || '').includes('***') ||
    String(customer.phone || '').includes('***') ||
    String(customer.fullName || '').includes('*')
  );
}

const ALLOWED_PAYMENT_PROTOCOLS = new Set(['http:', 'https:']);

export function validatePaymentUrl(
  rawUrl,
  allowedOrigin = import.meta.env.VITE_PAYMENT_ORIGIN,
) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, url: null, reason: 'EMPTY_URL' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, url: null, reason: 'INVALID_URL' };
  }

  if (!ALLOWED_PAYMENT_PROTOCOLS.has(parsed.protocol)) {
    return { valid: false, url: null, reason: 'INVALID_PROTOCOL' };
  }

  const configuredOrigin = typeof allowedOrigin === 'string' ? allowedOrigin.trim() : '';
  if (configuredOrigin) {
    let expectedOrigin;
    try {
      expectedOrigin = new URL(configuredOrigin).origin;
    } catch {
      return { valid: false, url: null, reason: 'INVALID_ALLOWED_ORIGIN' };
    }
    if (parsed.origin !== expectedOrigin) {
      return { valid: false, url: null, reason: 'ORIGIN_MISMATCH' };
    }
  }

  return { valid: true, url: parsed.toString(), reason: null };
}
