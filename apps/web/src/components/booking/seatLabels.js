import { SEAT_TYPES } from '@cinema/shared';

export const seatTypes = {
  [SEAT_TYPES.NORMAL]: 'Thường',
  [SEAT_TYPES.VIP]: 'VIP',
  [SEAT_TYPES.COUPLE]: 'Đôi',
};

export const seatStates = {
  available: 'Còn trống',
  selected: 'Đang chọn',
  held: 'Đang giữ',
  booked: 'Đã đặt',
};
