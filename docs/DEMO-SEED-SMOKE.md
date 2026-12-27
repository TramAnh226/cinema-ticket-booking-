# Seed demo và kiểm chứng nghiệp vụ (#23)

## Dữ liệu trên database mới

Compose chạy migration và toàn bộ seed Core API theo thứ tự `010` → `050`. Không cần gọi seed bằng tay sau khi khởi động thành công. Xem [README](../README.md) để tạo khóa service và xem 5 tài khoản đăng nhập.

`010`/`020` cung cấp 2 rạp, phòng/ghế, giá/combo, phim/thể loại. `030` cung cấp 4 suất tương lai và vé khách `DEMO0001`. `040` cung cấp tài khoản; `050` bổ sung 6 suất và 6 vé cho hai customer:

| Mã vé | Chủ sở hữu | Rạp | Ngày chiếu khi seed lần đầu | Trạng thái |
| --- | --- | --- | --- | --- |
| DEMO1001 | customer1 | Quan 1 | Hôm nay − 2 | checked_in |
| DEMO1002 | customer1 | Quan 1 | Hôm nay − 1 | cancelled |
| DEMO1003 | customer1 | Quan 1 | Ngày mai | confirmed |
| DEMO1004 | customer2 | Thu Duc | Hôm nay − 2 | checked_in |
| DEMO1005 | customer2 | Thu Duc | Hôm nay − 1 | expired |
| DEMO1006 | customer2 | Thu Duc | Ngày mai | confirmed |

Ngày tính theo `Asia/Ho_Chi_Minh`, giờ chiếu 10:00 tại Screen 1. Mỗi vé có ghế A1 và 1 Combo Solo, giá chụp tại thời điểm seed theo định dạng/loại ngày/loại ghế. Vé hủy/hết hạn có `booking_seats.active=false`, không đóng góp doanh thu; vé confirmed/checked_in có ghế active. Không tạo hold active hoặc phiên thanh toán đang chờ từ dữ liệu giả lập.

`050` chỉ tạo mã vé chưa tồn tại trong một transaction. Rerun giữ nguyên ID, lịch chiếu, giá, trạng thái và các chỉnh sửa đã có, kể cả ngày hôm sau. Không dịch vé cũ sang ngày mới. `030` vẫn cung cấp suất tương lai khi chạy lại; nếu cần bộ lịch sử mới, dùng database demo riêng mới. Seed báo lỗi và rollback khi thiếu prerequisite hoặc trùng khung giờ với suất khác; không dời lịch của quản trị viên. Nếu xóa riêng một vé nhưng để suất chiếu của nó, chạy lại `050` cũng báo trùng lịch: dùng database demo mới thay vì xóa lẻ dữ liệu liên kết.

Tất cả là dữ liệu mô phỏng trong Core DB. Các vé seed không có giao dịch tương ứng trong Payment DB và không tự gửi email. Để chứng minh tích hợp ba service, phải đặt và thanh toán một vé mới qua ứng dụng.

## Smoke test trên stack riêng

1. Khởi động Compose trên database/volume demo riêng, với khóa Ed25519 hợp lệ. Nếu đã có stack chạy, đổi cả project, `container_name` và các cổng để tránh ảnh hưởng stack đó. Cập nhật `CLIENT_ORIGIN`, `PUBLIC_API_URL`, Vite build args và truyền `PUBLIC_PAYMENT_URL` vào environment của Payment theo cổng mới (ví dụ `http://localhost:14001`); nếu không, URL checkout vẫn trỏ về cổng 4001 mặc định. Không xóa volume đang sử dụng. Kiểm tra `api-migrate` exit 0 và `/health` của 3 dịch vụ trả 200.
2. Đăng nhập `customer1@demo.cinema.local` (mật khẩu trong README), mở `/my-bookings`: có DEMO1001–1003; customer2 có DEMO1004–1006. Customer1 không xem được chi tiết vé customer2.
3. Đăng nhập manager, mở dashboard và chọn khoảng từ 7 ngày trước đến 10 ngày sau: chỉ thấy rạp Quan 1. Admin thấy cả 2 rạp; tổng tiền chỉ tính confirmed/checked_in. Không giả định bộ lọc tháng hiện tại chứa ngày mai khi hôm nay là cuối tháng.
4. Staff Quan 1 soát DEMO1003 thành công; soát lại trả 409. Soát DEMO1006 bị từ chối 404 theo quy ước che tài nguyên ngoài phạm vi. Hành động này làm thay đổi vé demo; chạy seed lại không đặt lại trạng thái.
5. Tạo đơn mới qua UI: chọn suất tương lai/ghế trống → checkout → Payment Sandbox thành công → booking confirmed → QR hiển thị → email vé xuất hiện trong Mailpit. Soát mã vé mới bằng staff của đúng rạp. Không dùng DEMO1003 để chứng minh Payment/Notification.
6. Chạy lại seed, kiểm tra không nhân đôi tài khoản/vé hoặc đặt lại vé đã soát. Giữ ảnh/log kết quả cho PR; không cần quay video ở bước này.

## Kiểm thử tự động

PostgreSQL integration chạy trên DB có tên kết thúc `_test`, tạo/dọn schema riêng:

```powershell
$env:BOOKING_TEST_DATABASE_URL = 'postgresql://postgres:<test-password>@127.0.0.1:55433/cinema_issue23_test'
npm.cmd run test:booking:db --workspace=@cinema/api
```

Bao phủ: 5 tài khoản đăng nhập, seed/rerun/rollback, snapshot giá và ghế, ngày Việt Nam, không trùng lịch, customer ownership, manager dashboard scope, staff check-in và chống soát trùng. CI chạy cùng nhóm test.

Bộ Playwright hiện có kiểm chứng giao dịch thật qua Payment/Notification. Chạy trên stack riêng, cấu hình các URL theo cổng của stack đó:

```powershell
$env:E2E_BASE_URL = 'http://localhost:15173'
$env:E2E_API_URL = 'http://localhost:14000/api/v1'
$env:E2E_PAYMENT_URL = 'http://localhost:14001'
$env:E2E_NOTIFICATION_URL = 'http://localhost:14002'
$env:E2E_MAILPIT_URL = 'http://localhost:18025'
$env:E2E_STAFF_EMAIL = 'staff@demo.cinema.local'
$env:E2E_STAFF_PASSWORD = 'CinemaDemo@2026'
$env:E2E_ADMIN_EMAIL = 'admin@demo.cinema.local'
$env:E2E_ADMIN_PASSWORD = 'CinemaDemo@2026'
npm.cmd run test:e2e
```

Cần Chromium của Playwright được cài sẵn. Bộ E2E tạo tài khoản/vé và gửi email thử; chỉ chạy trên môi trường demo riêng. Các giá trị cổng trên là ví dụ cho stack cô lập, không thay đổi cổng mặc định của repo.
