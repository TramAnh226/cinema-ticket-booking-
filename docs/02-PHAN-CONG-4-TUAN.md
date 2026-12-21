# Kế hoạch Phân công 4 Tuần — Nhóm 5 Thành viên (160 giờ)

> **Quy ước vai trò & Quy trình Git:**
> * **Trâm Anh (Leader):** Điều phối tiến độ, kiến trúc tổng thể, bảo mật lõi, tích hợp liên dịch vụ và tổng hợp báo cáo.
> * **Hoàng Nhi (PR Maintainer chính):** Chịu trách nhiệm review cuối cùng, kiểm tra CI (`lint`, `test`, `openapi:lint`, `build`) xanh, xử lý conflict và **merge PR vào `main`**.
> * **Reviewer:** Reviewer là người có phần mã hoặc hợp đồng bị PR ảnh hưởng, không mặc định một người cố định; mỗi PR cần ít nhất một reviewer khác tác giả. Quy tắc này thay cho việc kiểm chéo cố định ghi trong các bảng phân công.
> * **Nguyên tắc san đều Full-stack & Chấm điểm cá nhân (Mục 4.2):** Điểm cá nhân phụ thuộc đóng góp thực tế, lịch sử commit/PR đều đặn và phần trả lời vấn đáp khi demo. Vì vậy **cả 5 thành viên đều chia theo phân hệ dọc (Vertical Slice): mỗi người tự làm cả Backend (DB migration, Express API, OpenAPI, Supertest) lẫn Frontend (React UI, State, RTL/E2E test)** cho phân hệ của mình.

---

## Bảng phân công tổng quát theo thành viên (Cân bằng FE + BE)

| Thành viên | Prefix nhánh | Vai trò chính | Phân hệ sở hữu trọn gói (FE + BE) |
| :--- | :--- | :--- | :--- |
| **Trâm Anh** | `tramanh` | **Leader** | **BE:** Auth/RBAC nâng cao (`JWT`, `Refresh Rotation`, `authorize`, `scopeToCinema`), Webhook HMAC receiver, Ed25519 caller, Admin User API.<br>**FE:** Đăng nhập/Đăng ký/Xác thực email, Quên/Đổi mật khẩu, Hồ sơ cá nhân, Quản lý User.<br>**QA/Docs:** Ma trận test bảo mật (3.1), OpenAPI tổng hợp & Báo cáo PDF. |
| **Hoàng Nhi** | `hoangnhi` | **PR Maintainer chính** + Rạp & Suất chiếu | **Git/Ops:** Review cuối & Merge PR vào `main`, Deploy Cloud & `docker compose up`.<br>**BE:** Cụm rạp, Phòng chiếu & Sơ đồ ghế, Bảng giá, Combo, Lập lịch & Vận hành Suất chiếu.<br>**FE:** Trang Admin/Manager quản lý Rạp/Phòng/Bảng giá/Combo/Suất chiếu + component `DataTable` + RTL & Supertest. |
| **Anh Thư** | `anhthu` | **Phim, Tìm kiếm, Giữ ghế & Checkout** | **BE:** Migrations & CRUD Thể loại/Phim, API Tìm kiếm Autocomplete & Lọc nâng cao (index DB), API Giữ ghế tạm thời (`SELECT ... FOR UPDATE`, TTL, quy tắc ghế lẻ phía server).<br>**FE:** Layout responsive, Trang chủ, Tìm kiếm/Lọc URL, Chi tiết phim, `SeatMap`, Luồng Checkout Flux (`Context + useReducer`) + RTL & Lighthouse. |
| **Trọng Hiếu** | `tronghieu` | **PR Co-Reviewer** + Đặt vé, Tra cứu & E2E | **Git:** Kiểm chéo, rà soát PR hỗ trợ Hoàng Nhi.<br>**BE:** Migrations đặt vé, API Lịch chiếu & Trạng thái ghế (`< 100ms`), API Tạo Booking (Customer/Guest, gọi Payment API Key), Tra cứu vé (che PII), Hủy vé theo chính sách.<br>**FE:** Trang Tra cứu & Hủy vé, Lịch sử đặt vé + **Playwright E2E (5 luồng)** & Load test `autocannon`. |
| **Thảo Nguyên** | `thaonguyen` | **SOA Services, Soát vé, SSR & Thống kê** | **BE/UI SOA:** Toàn bộ `services/payment` (giả lập + HMAC) & `services/notification` (Ed25519 + QR + Mailpit), Staff Soát vé check-in (`scopeToCinema`), SSR `/share/movies/:slug` + đo CSR vs SSR, API Thống kê (`EXPLAIN ANALYZE`).<br>**FE:** Trang Staff Soát vé, Dashboard Thống kê Recharts, Seed dữ liệu mẫu. |

> *Quy ước tên nhánh: `<feat|fix|test|docs|chore>/<prefix>-<ten-task>` (chi tiết tên nhánh từng tuần xem tại [03-HANDOFF-CAI-DAT-VA-CONG-VIEC.md](03-HANDOFF-CAI-DAT-VA-CONG-VIEC.md)).*

---

## Lộ trình chi tiết theo 4 Tuần (40 giờ/tuần cả nhóm — ~8 giờ/người/tuần)

### Tuần 1: Khung dữ liệu lõi, Auth/RBAC, Danh mục & 2 Dịch vụ vệ tinh
**Mục tiêu chốt tuần 1:** Chạy thông luồng Đăng ký $\rightarrow$ Xác thực email (Mailpit) $\rightarrow$ Đăng nhập; Admin tạo được Rạp/Phòng/Phim/Combo; khách xem & tìm được phim/suất chiếu; `payment` & `notification` hoạt động độc lập.

| Thành viên | Đầu việc cụ thể (BE + FE) | Kết quả bàn giao (PR) |
| :--- | :--- | :--- |
| **Trâm Anh** | - **BE:** Knex migrations (`users`, `refresh_tokens`, `cinema_staff_assignments`), API `/auth/register`, `/verify-email`, `/login`, `/refresh` (rotation + reuse detection), `/logout` (`Origin` check), `authorize`, `scopeToCinema`.<br>- **FE:** Trang Đăng nhập, Đăng ký, Xác thực email nối `AuthContext` (JWT lưu RAM) và luồng tự làm mới access token. | `feat/tramanh-auth-rbac` |
| **Hoàng Nhi** | - **Git:** Thiết lập branch protection rule trên GitHub (`main` chỉ nhận qua PR), review & merge PR Tuần 1.<br>- **BE:** Migrations & CRUD API + Seed cho `cinemas`, `screens`, `seats` (normal/vip/couple), `pricing_rules`, `combos`.<br>- **FE:** Khung layout khu vực Admin + trang quản lý Cụm rạp & Phòng chiếu cơ bản. | `feat/hoangnhi-master-data` |
| **Anh Thư** | - **BE:** Migrations & CRUD API + Seed cho `genres`, `movies`, `movie_genres`; API Tìm kiếm phim Autocomplete (`GET /movies/suggest`) & Lọc danh sách phim.<br>- **FE:** Layout chung responsive mobile-first (360/768/1280px), bộ component shadcn/ui cơ bản, Trang chủ + Trang Danh sách phim có tìm kiếm Autocomplete. | `feat/anhthu-movies-search-be-fe` |
| **Trọng Hiếu** | - **Git:** Kiểm chéo, rà soát các PR Tuần 1 trước khi Hoàng Nhi merge.<br>- **BE:** Migrations cho `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_combos`, `processed_webhook_events`; API danh sách suất chiếu (lọc rạp/ngày/định dạng/khung giờ) & API trạng thái ghế (`< 100ms`).<br>- **FE:** Trang Chi tiết phim hiển thị lịch chiếu theo rạp/ngày/định dạng. | `feat/tronghieu-showtime-seat-api` |
| **Thảo Nguyên** | - **BE + UI (`payment`):** Migration `payment_transactions`, API tạo phiên (`x-api-key`), trang giả lập thanh toán (Thành công / Thất bại / Hết hạn) & phát Webhook HMAC.<br>- **BE (`notification`):** Migration `email_logs`, verify Ed25519, Nodemailer + Mailpit, email xác thực tài khoản (escaped HTML). | `feat/thaonguyen-soa-services` |

---

### Tuần 2: 5 Luồng nghiệp vụ chính (Đặt vé, Guest Checkout, Soát vé, SSR)
**Mục tiêu chốt tuần 2:** Thông toàn bộ 5 luồng nghiệp vụ chính từ đầu đến cuối; nhận được vé điện tử QR trên Mailpit; có trang SSR chia sẻ.

| Thành viên | Đầu việc cụ thể (BE + FE) | Kết quả bàn giao (PR) |
| :--- | :--- | :--- |
| **Trâm Anh** | - **BE:** `POST /api/v1/webhooks/payment` (verify HMAC, timestamp $\le 5$ phút, idempotency `event_id`), gọi `services/notification` bằng Ed25519 (60s) gửi vé QR & email hủy vé; API Quên/Đổi mật khẩu (thu hồi token family) + Admin quản lý User & gán rạp Staff/Manager.<br>- **FE:** Trang Hồ sơ cá nhân, Quên/Đổi mật khẩu & Trang Admin quản lý User/Phân quyền. | `feat/tramanh-webhook-ed25519-users` |
| **Hoàng Nhi** | - **Git:** Review & merge toàn bộ PR Tuần 2.<br>- **BE + FE:** API & UI Admin/Manager quản lý Bảng giá, Combo, thiết kế lưới ghế Phòng chiếu và **Vận hành Suất chiếu** (tạo suất, kiểm tra trùng phòng, chuyển trạng thái `scheduled` $\rightarrow$ `on_sale` $\rightarrow$ `started` $\rightarrow$ `completed`); component `DataTable` tái sử dụng. | `feat/hoangnhi-admin-showtime-ops` |
| **Anh Thư** | - **BE:** API Giữ ghế (`POST /seat-holds`, `DELETE /seat-holds/:id`) dùng transaction + `SELECT ... FOR UPDATE` chống giữ trùng, kiểm tra **quy tắc ghế lẻ** phía server, chống giữ ghế ảo (TTL + rate limit + giới hạn ghế).<br>- **FE:** Giao diện `SeatMap` (ghế thường/VIP/đôi, polling đồng bộ liên tục, phím tắt) + Luồng Checkout Flux (`BookingContext` + `useReducer`: chọn ghế $\rightarrow$ bắp nước $\rightarrow$ thông tin Customer/Guest) + Trang Admin CRUD Phim/Thể loại. | `feat/anhthu-seat-hold-checkout` |
| **Trọng Hiếu** | - **Git:** Kiểm chéo PR Tuần 2 hỗ trợ Hoàng Nhi (PR của Trọng Hiếu do Hoàng Nhi/Trâm Anh kiểm chéo).<br>- **BE:** API Tạo Booking (`POST /bookings` cho Customer & Guest, gọi `services/payment` bằng API Key), API **Tra cứu vé** (che PII, `Cache-Control: no-store`), API **Hủy vé** theo chính sách, API Lịch sử đặt vé.<br>- **FE:** Trang Tra cứu & Hủy vé (Guest/Customer) + Trang Lịch sử đặt vé & Xem vé QR. | `feat/tronghieu-booking-lookup-cancel` |
| **Thảo Nguyên** | - **BE + FE (Staff):** API & UI **Soát vé (Check-in)** theo mã đặt chỗ/QR + danh sách khán giả suất chiếu thuộc cụm rạp nhân viên (`scopeToCinema`).<br>- **BE (SSR & QR):** Hoàn thiện **SSR trang chia sẻ** `/share/movies/:slug` (lấy dữ liệu phim/lịch chiếu từ DB, escape XSS, OpenGraph) + sinh mã QR (`qrcode`) trong email vé điện tử. | `feat/thaonguyen-checkin-qr-ssr` |

---

### Tuần 3: Kiểm thử tự động, Ma trận Bảo mật, Thống kê & Tối ưu Hiệu năng
**Mục tiêu chốt tuần 3:** CI xanh hoàn toàn; coverage `services/api` $\ge 60\%$; hoàn thành 100% test bảo mật mục 3.1; đạt mục tiêu hiệu năng mục 3.3.

| Thành viên | Đầu việc cụ thể (BE + FE + QA) | Kết quả bàn giao (PR) |
| :--- | :--- | :--- |
| **Trâm Anh** | - Thực thi & lập biên bản toàn bộ **9 hạng mục Bảo mật mục 3.1** (JWT tamper/expired/`alg:none`, Refresh reuse detection, IDOR `scopeToCinema`, SQLi/XSS, CSRF Origin, Rate limit `429`/Body `413`, HMAC/Ed25519 invalid, che PII/lỗi 500, `npm audit`, quét secret trong `dist/`).<br>- Bổ sung Integration tests bảo mật vào Vitest/Supertest. | `test/tramanh-security-audit` |
| **Hoàng Nhi** | - **Git:** Review & merge PR Tuần 3.<br>- Rà soát OpenAPI 3.1 khớp 100% mã nguồn (`npm run openapi:export` + `openapi:lint`).<br>- Integration tests (Vitest + Supertest) cho cụm API Rạp/Phòng/Bảng giá/Combo/Suất chiếu + **RTL Component test** cho `DataTable`. | `test/hoangnhi-openapi-integration` |
| **Anh Thư** | - **Unit + Integration Test:** Unit test (Vitest $\ge 8$ cases) cho quy tắc ghế lẻ, tính giá, `bookingReducer`; Supertest cho API Phim/Tìm kiếm/Giữ ghế.<br>- **FE Test & Perf:** **RTL Component test** cho `SeatMap` & Form; tối ưu bundle đầu $\le 250$ KB gzip (`React.lazy`, ảnh poster `loading="lazy"` tránh CLS, WCAG AA, responsive 360/768/1280px) & đo Lighthouse Desktop ($\ge 80$). | `test/anhthu-seat-rtl-lighthouse` |
| **Trọng Hiếu** | - **Git:** Kiểm chéo PR Tuần 3 trước khi Hoàng Nhi merge.<br>- **Integration + E2E:** Integration tests (Supertest) cho API Booking/Lookup/Cancel (đảm bảo coverage `services/api` $\ge 60\%$); dựng bộ **Playwright E2E** chạy trên `docker compose up` phủ 5 luồng nghiệp vụ chính. | `test/tronghieu-unit-playwright-e2e` |
| **Thảo Nguyên** | - **BE + FE Thống kê:** API & UI **Dashboard Thống kê (Recharts)** (doanh thu, số vé, tỉ lệ lấp đầy theo phim/rạp/thời gian); đánh index PostgreSQL + chạy `EXPLAIN ANALYZE` (`< 200ms` list, `< 100ms` seat status).<br>- Bổ sung test cho `payment` & `notification`; chạy benchmark so sánh **CSR vs SSR**. | `feat/thaonguyen-analytics-explain` |

---

### Tuần 4: Cloud Deploy, Điểm cộng mở rộng (+10%), Báo cáo PDF & Video Demo
**Mục tiêu chốt tuần 4:** Hệ thống chạy ổn định trên Cloud URL công khai và `docker compose up`; nộp đủ Repo + Báo cáo PDF + Video Demo $\le 15$ phút.

| Thành viên | Đầu việc cụ thể | Kết quả bàn giao |
| :--- | :--- | :--- |
| **Trâm Anh** | - Điều phối kiểm thử hồi quy 5 luồng trên bản Cloud.<br>- Biên tập **Báo cáo PDF hoàn chỉnh** (đủ 7 mục theo 4.1: Yêu cầu/Use case, Kiến trúc SOA & số liệu CSR vs SSR, So sánh 3 kỹ thuật S2S, API/ERD, Kiến trúc FE/Flux/State, Bảo mật/Test/Hiệu năng, Quy trình/Commit stats).<br>- Kiểm tra README gốc & README từng service/module. | `docs/tramanh-report-final` |
| **Hoàng Nhi** | - Review & merge các PR cuối cùng, đóng băng bản phát hành trên `main`.<br>- Triển khai Cloud (Vercel cho SPA; Render hoặc DigitalOcean cho 3 Express services + PostgreSQL + Swagger UI công khai).<br>- Kiểm tra `docker compose up` trên máy sạch tự tạo DB + nạp dữ liệu mẫu. | `chore/hoangnhi-cloud-deploy` |
| **Anh Thư** | - Chụp ảnh màn hình Desktop & Mobile cho tất cả chức năng đưa vào báo cáo.<br>- Kiểm tra định dạng `Intl` (VNĐ, `Asia/Ho_Chi_Minh`) & thông báo lỗi tiếng Việt.<br>- Quay phần Demo Video cho luồng Tìm kiếm, Đặt vé Customer & Guest Checkout + Responsive. | `docs/anhthu-screenshots-demo` |
| **Trọng Hiếu** | - *(Tính năng mở rộng +10%)* Chạy **Load test `autocannon`** cho API lịch chiếu & API trạng thái ghế, xuất biểu đồ/số liệu vào báo cáo.<br>- Chạy lại Playwright E2E xác nhận bản release cuối.<br>- Quay phần Demo Video cho luồng Thiết lập hệ thống & Vận hành suất chiếu. | `test/tronghieu-autocannon-loadtest` |
| **Thảo Nguyên** | - Hoàn thiện **Seed dữ liệu mẫu** phong phú (đủ rạp, phim, suất chiếu, vé mẫu, 5 tài khoản demo).<br>- *(Tính năng mở rộng +10% nếu kịp)* Nâng cấp cập nhật trạng thái ghế real-time qua **WebSocket**.<br>- Quay phần Demo Video cho Soát vé Staff, Mailpit QR & Thống kê + ghép Video hoàn chỉnh $\le 15$ phút. | `feat/thaonguyen-seed-realtime` |
