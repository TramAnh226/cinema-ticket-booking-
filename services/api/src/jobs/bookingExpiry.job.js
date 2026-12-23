import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { createBookingModel } from '../models/booking.model.js';

/**
 * Job chạy định kỳ (mặc định mỗi 30 giây) chuyển các đơn pending_payment quá hạn
 * (sau khoảng đệm cấu hình mặc định 60 giây) sang expired và nhả ghế.
 */
export function startBookingExpiryJob({
  bookingModel = createBookingModel(),
  intervalMs = env.BOOKING_EXPIRY_JOB_INTERVAL_MS,
  bufferSeconds = env.BOOKING_EXPIRY_BUFFER_SECONDS,
} = {}) {
  let running = false;

  async function runOnce() {
    if (running) return 0;
    running = true;
    try {
      const count = await bookingModel.expirePendingBookings({ bufferSeconds });
      if (count > 0) {
        logger.info({ expiredCount: count }, 'Đã hết hạn các đơn chờ thanh toán quá thời gian');
      }
      return count;
    } catch (err) {
      logger.error({ err: err?.message }, 'Lỗi chạy job hết hạn đơn đặt vé');
      return 0;
    } finally {
      running = false;
    }
  }

  const timer = setInterval(runOnce, intervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return {
    runOnce,
    stop() {
      clearInterval(timer);
    },
  };
}
