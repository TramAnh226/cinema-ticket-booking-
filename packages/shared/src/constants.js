export const TIMEZONE = 'Asia/Ho_Chi_Minh';
export const CURRENCY = 'VND';

export const ROLES = Object.freeze({
  GUEST: 'guest',
  CUSTOMER: 'customer',
  STAFF: 'staff',
  MANAGER: 'manager',
  ADMIN: 'admin',
});

export const SEAT_TYPES = Object.freeze({
  NORMAL: 'normal',
  VIP: 'vip',
  COUPLE: 'couple',
});

export const SHOWTIME_FORMATS = Object.freeze({
  TWO_D: '2D',
  THREE_D: '3D',
  IMAX: 'IMAX',
});

export const SHOWTIME_STATUSES = Object.freeze({
  SCHEDULED: 'scheduled',
  ON_SALE: 'on_sale',
  STARTED: 'started',
  COMPLETED: 'completed',
});

export const BOOKING_STATUSES = Object.freeze({
  PENDING_PAYMENT: 'pending_payment',
  CONFIRMED: 'confirmed',
  CHECKED_IN: 'checked_in',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
});

export const MAX_SEATS_PER_BOOKING = 8;
export const SEAT_HOLD_TTL_SECONDS = 600; // 10 phút
export const BOOKING_PAYMENT_TTL_SECONDS = 600; // 10 phút chờ thanh toán
export const BOOKING_EXPIRY_BUFFER_SECONDS = 60; // 60 giây đệm trước khi job chuyển expired
export const BOOKING_CANCEL_MIN_MINUTES = 120; // Hủy vé trước giờ chiếu tối thiểu 2 giờ
export const BOOKING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const BOOKING_CODE_LENGTH = 10;
export const MAX_PAGE_SIZE = 100;

export const POSTER_CLOUD_NAME = 'x9plhzeb';
