# @cinema/shared

Module dùng chung cho Front-end và Back-end.

## Chức năng
* Hằng số hệ thống (`ROLES`, `SEAT_TYPES`, `SHOWTIME_STATUSES`, `BOOKING_STATUSES`, `TIMEZONE`).
* Định dạng `Intl` tiếng Việt (`formatVND`, `formatDateVN`, `formatTimeVN`).
* Hàm thuần khiết nghiệp vụ: `validateRowSingleSeatRule`, `validateSeatSelection`, `calculateBookingTotal`.
* Schema kiểm chứng dữ liệu `zod` 4 dùng chung FE/BE.

## Kiểm thử
```bash
npm test --workspace=@cinema/shared
```
