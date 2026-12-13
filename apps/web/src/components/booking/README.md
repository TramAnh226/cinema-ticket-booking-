# Chọn ghế

`SeatMap` hiển thị màn hình rạp, chú thích và nội dung hàng ghế do component cha cung cấp. Khi tải, lỗi hoặc không có nội dung, hiển thị phản hồi tương ứng. Truyền `null` khi sơ đồ trống.

## Luồng dữ liệu

Đặt `SeatSelectionSummary` và `SeatMap` trong cùng `BookingProvider` đã có ở `main.jsx`. Mỗi `BookingSeat` nhận `seat` gồm `id` ổn định, `label` (ví dụ A1), `number` (1), `type` và prop `status` riêng (available, held hoặc booked). Đây là dữ liệu hiển thị nội bộ.

1. Click, Enter hoặc Space trên nút ghế khả dụng phát `TOGGLE_SEAT` với payload là `seat`.
2. `bookingReducer` thêm hoặc bỏ theo ID. Sơ đồ và danh sách cùng đọc `state.selectedSeats` từ Context. Trạng thái selected được suy ra khi hiển thị.
3. Khi đạt `MAX_SEATS_PER_BOOKING`, chỉ có thể bỏ chọn. Khi luồng cha gửi `INIT_SHOWTIME` cho suất mới, reducer xóa lựa chọn cũ.

Chưa gọi endpoint hoặc đọc bảng dữ liệu. Chưa gắn route, đồng bộ trạng thái từ server, kiểm tra ghế lẻ, quy đổi ghế đôi, tính tiền hay giữ chỗ.

## Kiểm thử

Với hàng dài, dùng `SeatRow` nhận `label` và nội dung hàng do component cha bố trí. Đặt chiều rộng tối thiểu cho khung chung các hàng để sơ đồ cuộn ngang trong SeatMap. Nhãn hàng bám bên trái khi cuộn.

Kiểm tra trong trình duyệt với một hàng mẫu 30 ghế ở 360, 768 và 1280 px. Dùng Tab đến ghế cuối rồi Shift+Tab trở về đầu. Viền focus phải nằm trọn trong vùng cuộn và không bị nhãn hàng che. Chọn đủ 8 ghế, kiểm tra danh sách xuống dòng và trang không tràn ngang. RTL kiểm tra tên nhóm hàng, còn vị trí thực tế cần trình duyệt.

Từ thư mục gốc chạy `npm run test -w @cinema/web -- SeatMap.test.jsx SeatSelection.test.jsx`. Dùng Tab để chuyển qua các ghế khả dụng, Enter hoặc Space để chọn và bỏ chọn. Đối chiếu nhãn ghế trên sơ đồ với danh sách sau mỗi thao tác.
