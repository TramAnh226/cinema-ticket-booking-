# Chọn ghế

`SeatMap` hiển thị màn hình rạp, chú thích và nội dung hàng ghế do component cha cung cấp. Khi tải, lỗi hoặc không có nội dung, hiển thị phản hồi tương ứng. Truyền `null` khi sơ đồ trống.

## Luồng dữ liệu

Đặt `SeatSelectionSummary` và `SeatMap` trong cùng `BookingProvider` đã có ở `main.jsx`. Mỗi `BookingSeat` nhận `seat` gồm `id` ổn định, `label` (ví dụ A1), `number` (1), `type` và prop `status` riêng (available, held hoặc booked). Đây là dữ liệu hiển thị nội bộ.

1. Click, Enter hoặc Space trên nút ghế khả dụng phát `TOGGLE_SEAT` với payload là `seat`.
2. `bookingReducer` thêm hoặc bỏ theo ID. Sơ đồ và danh sách cùng đọc `state.selectedSeats` từ Context. Trạng thái selected được suy ra khi hiển thị.
3. Khi đạt `MAX_SEATS_PER_BOOKING`, chỉ có thể bỏ chọn. Khi luồng cha gửi `INIT_SHOWTIME` cho suất mới, reducer xóa lựa chọn cũ.

Chưa gọi endpoint hoặc đọc bảng dữ liệu. Chưa gắn route, đồng bộ trạng thái từ server, kiểm tra ghế lẻ, quy đổi ghế đôi, tính tiền hay giữ chỗ.

## Kiểm thử

Từ thư mục gốc chạy `npm run test -w @cinema/web -- SeatMap.test.jsx SeatSelection.test.jsx`. Dùng Tab để chuyển qua các ghế khả dụng, Enter hoặc Space để chọn và bỏ chọn. Đối chiếu nhãn ghế trên sơ đồ với danh sách sau mỗi thao tác.
