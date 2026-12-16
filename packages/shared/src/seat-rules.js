import { MAX_SEATS_PER_BOOKING, SEAT_TYPES, TIMEZONE } from './constants.js';

const DEFAULT_SEAT_MULTIPLIERS = {
  [SEAT_TYPES.NORMAL]: 1,
  [SEAT_TYPES.VIP]: 1.25,
  [SEAT_TYPES.COUPLE]: 2.1,
};

const vietnamWeekdayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIMEZONE,
  weekday: 'short',
});

/**
 * Xác định loại ngày ('weekend' hoặc 'weekday') theo múi giờ Việt Nam (Asia/Ho_Chi_Minh).
 */
export function getVietnamDayType(startsAt) {
  const date = startsAt instanceof Date ? startsAt : new Date(startsAt);
  const weekday = vietnamWeekdayFormatter.format(date);
  return weekday === 'Sat' || weekday === 'Sun' ? 'weekend' : 'weekday';
}

/**
 * Tính giá một ghế theo quy tắc E3:
 * Math.round(basePrice * multiplier + formatSurcharge).
 */
export function calculateSeatPrice({
  seatType,
  basePrice = 0,
  formatSurcharge = 0,
  vipMultiplier = DEFAULT_SEAT_MULTIPLIERS[SEAT_TYPES.VIP],
  coupleMultiplier = DEFAULT_SEAT_MULTIPLIERS[SEAT_TYPES.COUPLE],
} = {}) {
  const multipliers = {
    [SEAT_TYPES.NORMAL]: 1,
    [SEAT_TYPES.VIP]: Number(vipMultiplier),
    [SEAT_TYPES.COUPLE]: Number(coupleMultiplier),
  };
  const multiplier = multipliers[seatType] ?? 1;
  return Math.round(Number(basePrice) * multiplier + Number(formatSurcharge));
}

/**
 * Kiểm tra quy tắc ghế lẻ trên một hàng ghế:
 * Không cho phép để lại đúng 1 ghế trống lẻ kẹp giữa 2 ghế đã có người/đang chọn,
 * hoặc kẹp giữa mép tường (đầu/cuối hàng) và ghế đã chọn/đã đặt,
 * trừ khi tổng số ghế trống ban đầu trên hàng chỉ còn đúng 1 ghế.
 *
 * @param {Array<{id: string, col: number, status: 'available'|'held'|'booked'}>} rowSeats
 * @param {string[]} selectedSeatIds
 * @returns {{ valid: boolean, reason?: string, orphanCol?: number }}
 */
export function validateRowSingleSeatRule(rowSeats, selectedSeatIds) {
  if (!Array.isArray(rowSeats) || rowSeats.length === 0) {
    return { valid: true };
  }

  const selectedSet = new Set(selectedSeatIds);
  const sorted = [...rowSeats].sort((a, b) => a.col - b.col);

  const hasSelectionInRow = sorted.some((s) => selectedSet.has(s.id));
  if (!hasSelectionInRow) {
    return { valid: true };
  }

  const isOccupied = (seat) => seat.status !== 'available' || selectedSet.has(seat.id);

  for (let i = 0; i < sorted.length; i += 1) {
    const current = sorted[i];
    if (isOccupied(current)) continue;

    // Kiểm tra kích thước cụm ghế trống liên tiếp chứa current
    let left = i;
    while (left > 0 && !isOccupied(sorted[left - 1])) {
      left -= 1;
    }
    let right = i;
    while (right < sorted.length - 1 && !isOccupied(sorted[right + 1])) {
      right += 1;
    }

    const gapLength = right - left + 1;
    if (gapLength === 1) {
      // Kiểm tra nếu trước khi chọn, cụm trống ban đầu vốn > 1 (tức là chính thao tác chọn mới tạo ra ghế lẻ)
      const leftSelected = left > 0 && selectedSet.has(sorted[left - 1].id);
      const rightSelected = right < sorted.length - 1 && selectedSet.has(sorted[right + 1].id);
      if (leftSelected || rightSelected) {
        return {
          valid: false,
          reason: `Không được để trống 1 ghế lẻ tại cột ${current.col}`,
          orphanCol: current.col,
        };
      }
    }
  }

  return { valid: true };
}

/**
 * Kiểm tra toàn bộ sơ đồ ghế đang chọn (giới hạn số lượng + quy tắc ghế lẻ từng hàng).
 *
 * @param {Array<{id: string, row: string, col: number, status: 'available'|'held'|'booked'}>} allSeats
 * @param {string[]} selectedSeatIds
 */
export function validateSeatSelection(allSeats, selectedSeatIds) {
  if (!Array.isArray(selectedSeatIds) || selectedSeatIds.length === 0) {
    return { valid: false, reason: 'Vui lòng chọn ít nhất 1 ghế' };
  }
  if (selectedSeatIds.length > MAX_SEATS_PER_BOOKING) {
    return {
      valid: false,
      reason: `Mỗi đơn đặt tối đa ${MAX_SEATS_PER_BOOKING} ghế`,
    };
  }

  const rows = new Map();
  for (const seat of allSeats) {
    if (!rows.has(seat.row)) rows.set(seat.row, []);
    rows.get(seat.row).push(seat);
  }

  for (const [rowName, rowSeats] of rows.entries()) {
    const check = validateRowSingleSeatRule(rowSeats, selectedSeatIds);
    if (!check.valid) {
      return {
        valid: false,
        reason: `Hàng ${rowName}: ${check.reason}`,
        row: rowName,
        orphanCol: check.orphanCol,
      };
    }
  }

  return { valid: true };
}

/**
 * Tính tổng tiền vé & bắp nước (đơn vị VND, làm tròn về hàng nghìn hoặc đồng nguyên).
 */
export function calculateBookingTotal({
  seats = [],
  combos = [],
  basePrice = 0,
  formatSurcharge = 0,
  seatMultipliers = DEFAULT_SEAT_MULTIPLIERS,
}) {
  const seatSubtotal = seats.reduce((sum, seat) => {
    const multiplier = seatMultipliers[seat.type] ?? 1;
    const unitPrice = Math.round(basePrice * multiplier + formatSurcharge);
    return sum + unitPrice;
  }, 0);

  const comboSubtotal = combos.reduce((sum, combo) => {
    const qty = Math.max(0, Number(combo.quantity || 0));
    const price = Math.max(0, Number(combo.unitPrice || 0));
    return sum + Math.round(qty * price);
  }, 0);

  return {
    seatSubtotal,
    comboSubtotal,
    totalAmount: seatSubtotal + comboSubtotal,
  };
}
