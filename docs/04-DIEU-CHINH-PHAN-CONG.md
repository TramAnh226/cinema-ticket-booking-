# Kế hoạch phân công điều chỉnh — Nhóm 5 thành viên (13/12 – 24/12/2026)

> **Bối cảnh:** Hôm nay là 12/12/2026, deadline nộp đồ án là 24/12/2026. Tuần 1 đã hoàn thành. Nội dung công việc Tuần 2, 3, 4 của từng thành viên được **giữ nguyên**, chỉ chuyển từ kế hoạch 3 tuần thành kế hoạch chạy song song trong khoảng 12 ngày, kèm các điều chỉnh để giảm rủi ro tích hợp và dồn việc cuối kỳ.

## 0. Quy ước vai trò & quy trình Git

- **Trâm Anh (Leader):** điều phối tiến độ, kiến trúc tổng thể, bảo mật lõi, tích hợp liên dịch vụ, tổng hợp báo cáo.
- **Hoàng Nhi (PR Maintainer chính):** review cuối, kiểm tra CI (`lint`, `test`, `openapi:lint`, `build`) xanh, xử lý conflict và merge PR vào `main`.
- **Trọng Hiếu (PR Co-Reviewer):** kiểm chéo logic nghiệp vụ, test case, quy ước code trước khi Hoàng Nhi duyệt cuối (PR của Trọng Hiếu do Hoàng Nhi hoặc Trâm Anh kiểm chéo).
- **Phân hệ dọc (Vertical Slice):** cả 5 thành viên tự làm cả Backend (migration, Express API, OpenAPI, Supertest) lẫn Frontend (React UI, state, RTL/E2E test) cho phân hệ của mình.
- **Quy ước nhánh:** `<feat|fix|test|docs|chore>/<prefix>-<ten-task>`.
- **Quy ước PR mới:** mở PR sớm và chia nhỏ (BE một PR, FE một PR nếu cần). **PR đầu tiên của mỗi người mở chậm nhất 15/12.** Review diễn ra liên tục, không dồn đến cuối.

## 1. Nguyên tắc phân chia lại

- Tuần 1 đã hoàn thành, không phân công lại.
- Không thêm, xóa hoặc thay đổi nội dung công việc của bất kỳ thành viên nào.
- Backend và Frontend tiếp tục triển khai song song.
- Hoàn thành tính năng trước, sau đó tập trung kiểm thử, tích hợp, triển khai.
- **Mục tiêu nộp xong tối 23/12**; ngày 24/12 là ngày dự phòng và kiểm tra cuối.

## 2. Lịch trình tổng thể mới

| Thời gian | Giai đoạn | Nội dung chính |
| :-- | :-- | :-- |
| 13/12 – 14/12 | Chuẩn bị tích hợp | Chốt hợp đồng API (request/response) giữa các phần phụ thuộc, dùng mock tạm; seed dữ liệu tối thiểu (rạp, phim, suất chiếu, tài khoản demo). |
| 13/12 – 17/12 | Giai đoạn 1: Hoàn thiện 5 luồng nghiệp vụ | Đặt vé, Guest Checkout; giữ ghế, thanh toán, webhook; soát vé, QR, SSR; quản lý suất chiếu và User. |
| 18/12 – 20/12 | Giai đoạn 2: Kiểm thử, bảo mật, tối ưu | Integration, Unit, RTL, Playwright; ma trận bảo mật; OpenAPI, coverage; Dashboard thống kê, hiệu năng; deploy thử Cloud (18–19/12). |
| 21/12 – 22/12 | Giai đoạn 3: Hoàn thiện, triển khai, báo cáo | Deploy Cloud chính thức, Docker Compose; hồi quy; screenshots; quay demo; viết báo cáo. Đóng băng code tối 22/12. |
| 23/12 | Chốt và nộp | Chốt PDF, ghép Video Demo, nộp bài. |
| 24/12 | Dự phòng | Kiểm tra cuối, xử lý sự cố nộp bài nếu có. |

## 3. Mốc kiểm soát chung của nhóm

| Ngày | Yêu cầu bắt buộc |
| :-- | :-- |
| 14/12 | Chốt hợp đồng API giữa các phần phụ thuộc; có seed dữ liệu tối thiểu trên `main`. |
| 15/12 | Mỗi người đã mở ít nhất một PR; bắt đầu review liên tục. |
| 17/12 | Hoàn thành tính năng chính của cả 5 thành viên; tất cả PR tính năng đã được tạo. |
| 18/12 | Review xong và merge vào `main`; có bản tích hợp, bắt đầu kiểm thử chung; deploy thử Cloud (18–19/12). |
| 20/12 | Hoàn thành kiểm thử, bảo mật, OpenAPI, tối ưu hiệu năng; có seed đầy đủ; chạy xong autocannon. |
| 21/12 | Deploy Cloud chính thức, kiểm tra Docker Compose; bắt đầu chụp screenshots, quay demo, viết báo cáo. |
| 22/12 | Hồi quy 5 luồng; hoàn thiện screenshots, demo; **đóng băng code tối 22/12**. |
| 23/12 | Merge PR cuối (chỉ sửa lỗi nghiêm trọng), chốt PDF, ghép Video Demo, **nộp bài**. |
| 24/12 | Ngày dự phòng, kiểm tra sản phẩm cuối. |

## 4. Deadline chi tiết cho từng thành viên

Các mốc là hạn hoàn thành và tạo PR, không phải thời điểm bắt đầu. Việc phụ thuộc code của người khác cần phối hợp sớm.

### Trâm Anh — Leader

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | Webhook HMAC (`POST /api/v1/webhooks/payment`: verify HMAC, timestamp ≤ 5 phút, idempotency `event_id`); gọi `services/notification` bằng Ed25519 gửi vé QR và email hủy vé; API Quên/Đổi mật khẩu (thu hồi token family); Admin quản lý User và gán rạp Staff/Manager; FE Hồ sơ cá nhân, Quên/Đổi mật khẩu, Admin quản lý User/Phân quyền. *Gợi ý: làm trước các việc độc lập (Quên/Đổi mật khẩu, Admin User), làm webhook sau khi Booking của Trọng Hiếu chạy được.* |
| 20/12 | Thực thi và lập biên bản 9 hạng mục bảo mật mục 3.1; bổ sung Integration tests bảo mật vào Vitest/Supertest. |
| 22–23/12 | Điều phối kiểm thử hồi quy 5 luồng trên Cloud (22/12); biên tập Báo cáo PDF hoàn chỉnh đủ 7 mục theo 4.1 (bắt đầu viết từ 21/12, chừa chỗ cho số liệu, 23/12 chỉ điền và rà soát); kiểm tra README gốc và README từng service/module. |

PR: `feat/tramanh-webhook-ed25519-users`, `test/tramanh-security-audit`, `docs/tramanh-report-final`

### Hoàng Nhi — PR Maintainer chính

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | API và UI Admin/Manager quản lý Bảng giá, Combo, thiết kế lưới ghế Phòng chiếu và Vận hành Suất chiếu; component `DataTable` tái sử dụng. Review PR liên tục từ 15/12. |
| 18/12 | Review cuối và merge toàn bộ PR Tuần 2 vào `main` để có bản tích hợp. |
| 18–19/12 | Deploy thử Cloud bản đã tích hợp để phát hiện sớm lỗi biến môi trường, CORS, cookie refresh token, kiểm tra `Origin` khác domain, PostgreSQL, cold start. |
| 20/12 | Rà soát OpenAPI 3.1 khớp 100% mã nguồn; Integration tests cho cụm API Rạp/Phòng/Bảng giá/Combo/Suất chiếu và RTL Component test cho `DataTable`. |
| 22–23/12 | Review và merge PR cuối, đóng băng bản phát hành trên `main` (tối 22/12); triển khai Cloud chính thức (Vercel cho SPA; Render hoặc DigitalOcean cho 3 Express services + PostgreSQL + Swagger UI công khai); kiểm tra `docker compose up` trên máy sạch tự tạo DB và nạp dữ liệu mẫu. |

PR: `feat/hoangnhi-admin-showtime-ops`, `test/hoangnhi-openapi-integration`, `chore/hoangnhi-cloud-deploy`

### Anh Thư — Phim, Tìm kiếm, Giữ ghế và Checkout

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | API Giữ ghế (`POST /seat-holds`, `DELETE /seat-holds/:id`) dùng transaction + `SELECT ... FOR UPDATE` chống giữ trùng, kiểm tra quy tắc ghế lẻ phía server, chống giữ ghế ảo (TTL + rate limit + giới hạn ghế); FE `SeatMap`, polling đồng bộ liên tục, phím tắt; Checkout Flux (`BookingContext` + `useReducer`); Admin CRUD Phim/Thể loại. Phối hợp sớm với Trọng Hiếu về Seat Hold và Booking. |
| 20/12 | Unit test (Vitest ≥ 8 cases) cho quy tắc ghế lẻ, tính giá, `bookingReducer` (viết song song khi code, không đợi 18/12); Supertest cho API Phim/Tìm kiếm/Giữ ghế; RTL Component test cho `SeatMap` và Form; tối ưu bundle đầu ≤ 250 KB gzip, `React.lazy`, ảnh poster lazy loading tránh CLS, WCAG AA, responsive 360/768/1280px; đo Lighthouse Desktop ≥ 80. |
| 21–23/12 | Chụp ảnh màn hình Desktop và Mobile cho tất cả chức năng đưa vào báo cáo (21–22/12 trên bản đã tích hợp); kiểm tra định dạng `Intl` (VNĐ, `Asia/Ho_Chi_Minh`) và thông báo lỗi tiếng Việt; quay Demo Video cho luồng Tìm kiếm, Đặt vé Customer và Guest Checkout + Responsive. Có thể hỗ trợ Thảo Nguyên ghép video sau khi quay xong phần của mình. |

PR: `feat/anhthu-seat-hold-checkout`, `test/anhthu-seat-rtl-lighthouse`, `docs/anhthu-screenshots-demo`

### Trọng Hiếu — Đặt vé, Tra cứu và E2E

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 17/12 | API Tạo Booking (`POST /bookings` cho Customer & Guest, gọi `services/payment` bằng API Key); API Tra cứu vé (che PII, `Cache-Control: no-store`); API Hủy vé theo chính sách; API Lịch sử đặt vé; FE Trang Tra cứu & Hủy vé (Guest/Customer), Trang Lịch sử đặt vé và Xem vé QR. Kiểm chéo PR của các thành viên từ 15/12 để chia tải cho Hoàng Nhi. |
| 18/12 | Hoàn tất kiểm chéo PR Tuần 2 trước khi Hoàng Nhi merge. |
| 20/12 | Integration tests (Supertest) cho API Booking/Lookup/Cancel, đảm bảo coverage `services/api` ≥ 60%; dựng bộ Playwright E2E chạy trên `docker compose up` phủ 5 luồng nghiệp vụ chính; chạy Load test `autocannon` cho API lịch chiếu và API trạng thái ghế ngay khi có bản tích hợp (bằng `docker compose` local, xong chậm nhất 21/12). |
| 22–23/12 | Xuất biểu đồ/số liệu autocannon vào báo cáo; chạy lại Playwright E2E xác nhận bản release cuối; quay Demo Video cho luồng Thiết lập hệ thống và Vận hành suất chiếu. |

PR: `feat/tronghieu-booking-lookup-cancel`, `test/tronghieu-unit-playwright-e2e`, `test/tronghieu-autocannon-loadtest`

### Thảo Nguyên — SOA Services, Soát vé, SSR và Thống kê

| Deadline | Công việc cần hoàn thành |
| :-- | :-- |
| 14/12 | Seed dữ liệu tối thiểu (rạp, phim, suất chiếu, tài khoản demo) để các thành viên có dữ liệu test. |
| 17/12 | API và UI Soát vé (Check-in) theo mã đặt chỗ/QR + danh sách khán giả suất chiếu thuộc cụm rạp nhân viên (`scopeToCinema`); hoàn thiện SSR trang chia sẻ `/share/movies/:slug` (dữ liệu phim/lịch chiếu từ DB, escape XSS, OpenGraph); sinh mã QR (`qrcode`) trong email vé điện tử. Phối hợp sớm với Trâm Anh về Webhook, HMAC và Ed25519. |
| 20/12 | API và UI Dashboard Thống kê (Recharts) (doanh thu, số vé, tỉ lệ lấp đầy theo phim/rạp/thời gian); đánh index PostgreSQL và chạy `EXPLAIN ANALYZE` (< 200ms list, < 100ms seat status); bổ sung test cho `payment` và `notification`; chạy benchmark so sánh CSR vs SSR; **hoàn thiện Seed dữ liệu mẫu phong phú** (đủ rạp, phim, suất chiếu, vé mẫu, 5 tài khoản demo). |
| 22–23/12 | Quay Demo Video cho Soát vé Staff, Mailpit QR và Thống kê; ghép Video hoàn chỉnh ≤ 15 phút (nhận đoạn quay của các thành viên khác chậm nhất 22/12 tối). **Cuối cùng, chỉ nếu mọi thứ khác đã xanh:** nâng cấp cập nhật trạng thái ghế real-time qua WebSocket (tính năng mở rộng +10%); cắt ngay nếu trễ. |

PR: `feat/thaonguyen-checkin-qr-ssr`, `feat/thaonguyen-analytics-explain`, `feat/thaonguyen-seed-realtime`

## 5. Lưu ý quan trọng khi triển khai

1. **Review liên tục:** Hoàng Nhi review PR từ 15/12, không đợi đến cuối. Trọng Hiếu kiểm chéo trước khi Hoàng Nhi duyệt cuối và merge. Việc merge PR Tuần 2 hoàn tất trong 18/12.
2. **Tích hợp sớm, chốt hợp đồng API trong 13–14/12:**
   - Trâm Anh phối hợp Thảo Nguyên về Webhook, HMAC và Ed25519.
   - Anh Thư phối hợp Trọng Hiếu về Seat Hold và Booking.
   - Hoàng Nhi phối hợp các thành viên về dữ liệu Rạp, Phòng, Suất chiếu.
   - Dùng mock tạm để không phải đợi nhau đến 17/12.
3. **Không đợi đến cuối mới chạy thử toàn hệ thống:** có bản tích hợp từ 18/12; deploy thử Cloud 18–19/12.
4. **Không dồn việc vào 23/12:** autocannon chạy từ 20–21/12, screenshots và quay demo từ 21–22/12, báo cáo viết dần từ 21/12.
5. **Ngày 24/12 là dự phòng**, không xếp việc mới; mục tiêu nộp xong tối 23/12.
6. **Ưu tiên:** hoàn thành chức năng bắt buộc và các tiêu chí chấm điểm trước. Hai tính năng mở rộng +10% (Load test và WebSocket nếu kịp) giữ nguyên nội dung nhưng không được ảnh hưởng tiến độ sản phẩm chính.
