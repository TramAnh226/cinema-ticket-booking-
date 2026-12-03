# Kế hoạch Phân công 4 Tuần — Nhóm 5 Thành viên (160 giờ)

> **Quy ước vai trò & Quy trình Git:**
> * **Trâm Anh (Leader):** Điều phối tiến độ, kiến trúc tổng thể, bảo mật lõi, tích hợp liên dịch vụ và tổng hợp báo cáo.
> * **Hoàng Nhi (PR Maintainer chính):** Chịu trách nhiệm review cuối cùng, kiểm tra CI (`lint`, `test`, `openapi:lint`, `build`) xanh, xử lý conflict và **merge PR vào `main`**.
> * **Trọng Hiếu (PR Co-Reviewer / Kiểm chéo):** Kiểm tra chéo logic nghiệp vụ, test case, quy ước code và rà soát PR trước khi **Hoàng Nhi** duyệt cuối và merge (giúp chia tải review).
> * **Nguyên tắc chấm điểm cá nhân (Mục 4.2):** Điểm cá nhân phụ thuộc mức độ đóng góp thực tế, lịch sử commit/PR đều đặn qua các tuần và khả năng trả lời vấn đáp khi demo. Vì vậy mỗi thành viên đều phụ trách trọn gói **Backend + Frontend + Unit/Integration Test** cho phân hệ của mình và tạo PR đều đặn mỗi tuần.

---

## Bảng phân công tổng quát theo thành viên

| Thành viên | Prefix nhánh | Vai trò chính | Phân hệ sở hữu (Ownership) |
| :--- | :--- | :--- | :--- |
| **Trâm Anh** | `tramanh` | **Leader** | Auth/RBAC nâng cao (`JWT`, `Refresh Rotation`, `authorize`, `scopeToCinema`), Webhook HMAC receiver, Security Audit & Test Matrix (mục 3.1), Tổng hợp OpenAPI & Báo cáo PDF |
| **Hoàng Nhi** | `hoangnhi` | **PR Maintainer chính** + Quản trị & Vận hành | Review cuối & Merge toàn bộ PR vào `main`, CRUD Cụm rạp/Phòng/Ghế/Phim/Bảng giá/Combo, Lập lịch & Vận hành Suất chiếu, `DataTable` + Deploy Cloud & `docker compose up` |
| **Anh Thư** | `anhthu` | Frontend Core & Checkout UX | Trang chủ, Tìm kiếm Autocomplete & Bộ lọc URL, Chi tiết phim, Luồng Checkout Flux (`Context + useReducer`), `SeatMap` trực quan & đồng bộ ghế, Responsive 360/768/1280 + Lighthouse + RTL tests |
| **Trọng Hiếu** | `tronghieu` | **PR Co-Reviewer (Kiểm chéo)** + Đặt vé, Giữ ghế & E2E | Kiểm chéo & rà soát PR trước khi Hoàng Nhi merge; DB & API Suất chiếu, Giữ ghế TTL + DB lock (`SELECT FOR UPDATE`), Quy tắc ghế lẻ & tính giá, Tra cứu & Hủy vé (Guest/Customer), Lịch sử đặt vé, Playwright E2E (5 luồng) & Load test `autocannon` |
| **Thảo Nguyên** | `thaonguyen` | SOA Services, Soát vé & Thống kê | Toàn bộ `services/payment` (UI giả lập + HMAC), toàn bộ `services/notification` (Ed25519 + QR + Mailpit), Staff Soát vé check-in, SSR `/share/movies/:slug` + đo CSR vs SSR, Dashboard Recharts & `EXPLAIN ANALYZE` |

> *Quy ước tên nhánh: `<feat|fix|test|docs|chore>/<prefix>-<ten-task>` (chi tiết tên nhánh từng tuần xem tại [03-HANDOFF-CAI-DAT-VA-CONG-VIEC.md](03-HANDOFF-CAI-DAT-VA-CONG-VIEC.md)).*

---

## Lộ trình chi tiết theo 4 Tuần (40 giờ/tuần cả nhóm — ~8 giờ/người/tuần)

### Tuần 1: Khung dữ liệu lõi, Auth/RBAC, Danh mục & 2 Dịch vụ vệ tinh
**Mục tiêu chốt tuần 1:** Chạy thông luồng Đăng ký $\rightarrow$ Xác thực email (Mailpit) $\rightarrow$ Đăng nhập; Admin tạo được Rạp/Phòng/Phim/Combo; `payment` & `notification` hoạt động độc lập.

| Thành viên | Đầu việc cụ thể (Tuần 1) | Kết quả bàn giao (PR) |
| :--- | :--- | :--- |
| **Trâm Anh** | - Viết Knex migrations cho `users`, `refresh_tokens`, `cinema_staff_assignments`.<br>- Implement `/auth/register`, `/auth/verify-email`, `/auth/login`, `/auth/refresh` (rotation + reuse detection), `/auth/logout` + `Origin` check.<br>- Hoàn thiện `authorize` & `scopeToCinema`. | `PR-W1-tramanh-auth-rbac`: API Auth + Supertest Auth pass + cập nhật OpenAPI. |
| **Hoàng Nhi** | - Thiết lập branch protection rule trên GitHub (`main` chỉ nhận qua PR), review & merge các PR Tuần 1.<br>- Viết migrations & CRUD API + seed cho `cinemas`, `screens`, `seats` (normal/vip/couple), `genres`, `movies`, `pricing_rules`, `combos`. | `PR-W1-hoangnhi-master-data`: CRUD Master Data + Seed mẫu + OpenAPI. |
| **Anh Thư** | - Xây dựng UI hệ thống (layout, navbar responsive mobile-first, bộ component shadcn/ui: Input, Select, Dialog, Badge, Toast).<br>- Trang Đăng nhập / Đăng ký / Xác thực email nối `AuthContext` (JWT trong RAM) + Trang chủ hiển thị danh sách phim. | `PR-W1-anhthu-auth-home-ui`: UI Auth + HomePage responsive 360/768/1280. |
| **Trọng Hiếu** | - Kiểm chéo, rà soát các PR Tuần 1 trước khi Hoàng Nhi merge.<br>- Viết migrations cho `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_combos`, `processed_webhook_events`.<br>- API lấy danh sách suất chiếu (lọc theo rạp, ngày, định dạng, khung giờ) & API trạng thái ghế (`< 100ms`). | `PR-W1-tronghieu-showtime-seat-api`: Schema đặt vé + API lịch chiếu & sơ đồ ghế. |
| **Thảo Nguyên** | - Hoàn thiện `services/payment`: migration `payment_transactions`, trang HTML/JSON thanh toán giả lập (Nút Thành công / Thất bại / Hết hạn), gửi Webhook HMAC về Core.<br>- Hoàn thiện `services/notification`: migration `email_logs`, Nodemailer + Mailpit, template email xác thực tài khoản (escaped HTML). | `PR-W1-thaonguyen-soa-services`: 2 dịch vụ Payment & Notification chạy được trên Docker Compose. |

---

### Tuần 2: 5 Luồng nghiệp vụ chính (Đặt vé, Guest Checkout, Soát vé, SSR)
**Mục tiêu chốt tuần 2:** Thông toàn bộ 5 luồng nghiệp vụ chính từ đầu đến cuối; nhận được vé điện tử QR trên Mailpit; có trang SSR chia sẻ.

| Thành viên | Đầu việc cụ thể (Tuần 2) | Kết quả bàn giao (PR) |
| :--- | :--- | :--- |
| **Trâm Anh** | - Implement `POST /api/v1/webhooks/payment` (xác minh HMAC, timestamp $\le 5$ phút, idempotency `event_id`).<br>- Tích hợp Core API gọi `services/notification` bằng Ed25519 (hạn 60s) để gửi vé điện tử QR & email hủy vé.<br>- API Quên/Đổi mật khẩu (thu hồi token family) + Admin quản lý User & gán rạp cho Staff/Manager. | `PR-W2-tramanh-webhook-ed25519-users`: Luồng xác nhận vé S2S + Quản lý User/Role. |
| **Hoàng Nhi** | - Review & merge toàn bộ PR Tuần 2.<br>- API & UI Admin/Manager: Quản lý Cụm rạp, Phòng chiếu (tạo sơ đồ ghế trực quan), Phim, Combo, Bảng giá và **Vận hành suất chiếu** (tạo suất, kiểm tra trùng phòng, chuyển trạng thái `scheduled` $\rightarrow$ `on_sale` $\rightarrow$ `started` $\rightarrow$ `completed`).<br>- Xây dựng component `DataTable` tái sử dụng. | `PR-W2-hoangnhi-admin-showtime-ops`: Toàn bộ trang quản trị & vận hành suất chiếu + `DataTable`. |
| **Anh Thư** | - Hoàn thiện Tìm kiếm phim **Autocomplete** + bộ lọc nâng cao đồng bộ URL (`Data Router`).<br>- Trang Chi tiết phim + chọn suất chiếu.<br>- Xây dựng `SeatMap` (ghế thường/VIP/đôi, phím tắt bàn phím, polling đồng bộ ghế liên tục) + Luồng Checkout Flux (`BookingContext` + `useReducer`) cho cả Customer & Guest Checkout. | `PR-W2-anhthu-search-seatmap-checkout`: Trải nghiệm đặt vé hoàn chỉnh FE. |
| **Trọng Hiếu** | - Kiểm chéo, rà soát PR Tuần 2 hỗ trợ Hoàng Nhi (riêng PR của Trọng Hiếu sẽ do Hoàng Nhi hoặc Trâm Anh kiểm chéo).<br>- API Giữ ghế (`POST /seat-holds`) dùng transaction + `SELECT ... FOR UPDATE` chống giữ trùng, kiểm tra quy tắc ghế lẻ và giới hạn chống giữ ghế ảo.<br>- API Tạo booking (`POST /bookings` hỗ trợ Customer & Guest) gọi `services/payment` bằng API Key.<br>- API & UI **Tra cứu vé** (che PII, `Cache-Control: no-store`), **Hủy vé** theo chính sách, Lịch sử đặt vé & Hồ sơ cá nhân. | `PR-W2-tronghieu-booking-lookup-cancel`: Đặt vé, tra cứu, hủy vé & hồ sơ khách hàng. |
| **Thảo Nguyên** | - API & UI **Staff Soát vé (Check-in)** theo mã đặt chỗ/QR + xem danh sách khán giả thuộc cụm rạp của nhân viên.<br>- Hoàn thiện **SSR trang chia sẻ** `/share/movies/:slug` (hiển thị thông tin phim + lịch chiếu từ DB, escape XSS, OpenGraph meta).<br>- Tích hợp sinh mã QR (`qrcode`) vào email vé điện tử tại `services/notification`. | `PR-W2-thaonguyen-checkin-qr-ssr`: Soát vé Staff + Email QR + SSR `/share`. |

---

### Tuần 3: Kiểm thử tự động, Ma trận Bảo mật, Thống kê & Tối ưu Hiệu năng
**Mục tiêu chốt tuần 3:** CI xanh hoàn toàn; coverage `services/api` $\ge 60\%$; hoàn thành 100% test bảo mật mục 3.1; đạt mục tiêu hiệu năng mục 3.3.

| Thành viên | Đầu việc cụ thể (Tuần 3) | Kết quả bàn giao (PR) |
| :--- | :--- | :--- |
| **Trâm Anh** | - Thực hiện và lập biên bản kiểm thử toàn bộ **9 hạng mục Bảo mật mục 3.1** (JWT tamper/expired/`alg:none`, Refresh reuse detection, IDOR `scopeToCinema`, SQLi/XSS, CSRF Origin, Rate limit `429`/Body `413`, HMAC/Ed25519 invalid, che PII/lỗi 500, `npm audit` & rà soát secret trong `dist/`).<br>- Bổ sung test bảo mật tự động vào Vitest. | `PR-W3-tramanh-security-audit`: Test tự động các case bảo mật 3.1 + Biên bản kết quả kiểm thử bảo mật. |
| **Hoàng Nhi** | - Review & merge PR Tuần 3.<br>- Rà soát OpenAPI 3.1 khớp 100% với code (`npm run openapi:export` + `openapi:lint`).<br>- Viết Integration tests (Vitest + Supertest + test DB riêng) cho toàn bộ endpoint Admin/Manager/Showtime để nâng coverage `services/api` $\ge 60\%$. | `PR-W3-hoangnhi-openapi-integration-tests`: OpenAPI chuẩn chỉnh + Integration test đạt coverage $\ge 60\%$. |
| **Anh Thư** | - Viết **Component tests (React Testing Library)** cho cả 3 component: Form (validation + lỗi server), `SeatMap`, `DataTable`.<br>- Tối ưu bundle đầu $\le 250$ KB (gzip) bằng `React.lazy()`, tối ưu ảnh poster (`loading="lazy"`, fixed aspect ratio tránh CLS), kiểm tra WCAG AA & responsive 360/768/1280px.<br>- Đo Lighthouse Desktop ($\ge 80$) + đo số liệu **CSR vs SSR**. | `PR-W3-anhthu-rtl-perf-lighthouse`: RTL tests + Báo cáo tối ưu bundle & Lighthouse/CSR-SSR. |
| **Trọng Hiếu** | - Kiểm chéo, rà soát PR Tuần 3 trước khi Hoàng Nhi merge.<br>- Viết **Unit tests (Vitest)** đạt $\ge 8$ cases/module (quy tắc ghế lẻ, tính giá, `bookingReducer`, Zod schemas).<br>- Viết Integration tests (Supertest) cho luồng Booking/SeatHold/Lookup/Cancel.<br>- Dựng bộ **Playwright E2E** chạy trên `docker compose up` phủ đủ 5 luồng nghiệp vụ chính. | `PR-W3-tronghieu-unit-and-playwright-e2e`: Bộ Unit test + Playwright E2E 5 luồng chính. |
| **Thảo Nguyên** | - API & UI **Dashboard Thống kê (Recharts)**: doanh thu, số vé bán, tỉ lệ lấp đầy theo phim, theo rạp và theo thời gian.<br>- Đánh chỉ mục PostgreSQL + chạy `EXPLAIN ANALYZE` chứng minh truy vấn tối ưu (`< 200ms` list, `< 100ms` seat status).<br>- Bổ sung test cho `services/payment` và `services/notification`. | `PR-W3-thaonguyen-analytics-explain`: Dashboard Recharts + Benchmark `EXPLAIN ANALYZE`. |

---

### Tuần 4: Cloud Deploy, Điểm cộng mở rộng (+10%), Báo cáo PDF & Video Demo
**Mục tiêu chốt tuần 4:** Hệ thống chạy ổn định trên Cloud URL công khai và `docker compose up`; nộp đủ Repo + Báo cáo PDF + Video Demo $\le 15$ phút.

| Thành viên | Đầu việc cụ thể (Tuần 4) | Kết quả bàn giao |
| :--- | :--- | :--- |
| **Trâm Anh** | - Điều phối kiểm thử hồi quy 5 luồng trên bản Cloud.<br>- Biên tập **Báo cáo PDF hoàn chỉnh** (đủ 7 mục theo 4.1: Yêu cầu/Use case, Kiến trúc SOA & số liệu CSR vs SSR, API/ERD, Kiến trúc FE/Flux/State, Bảo mật/Test/Hiệu năng, Quy trình/Commit stats).<br>- Kiểm tra README gốc & README từng service/module. | Báo cáo PDF hoàn chỉnh + Tài liệu kỹ thuật đồng bộ. |
| **Hoàng Nhi** | - Review & merge các PR hoàn thiện cuối cùng, đóng băng bản phát hành trên `main`.<br>- Triển khai Cloud (Vercel cho SPA; Render hoặc DigitalOcean cho 3 Express services + PostgreSQL + Swagger UI công khai).<br>- Kiểm tra `docker compose up` trên máy sạch tự tạo DB + nạp dữ liệu mẫu. | Cloud URL + Swagger UI công khai + Bản Docker chạy sạch. |
| **Anh Thư** | - Chụp ảnh màn hình Desktop & Mobile cho tất cả chức năng đưa vào báo cáo.<br>- Kiểm tra lại định dạng `Intl` (VNĐ, `Asia/Ho_Chi_Minh`) và thông báo lỗi tiếng Việt.<br>- Quay phần Demo Video cho luồng Khách hàng, Guest Checkout & Giao diện Responsive. | Bộ ảnh minh họa + Video Demo phần Khách hàng. |
| **Trọng Hiếu** | - *(Tính năng mở rộng +10%)* Chạy **Load test `autocannon`** cho API lịch chiếu & API trạng thái ghế, xuất biểu đồ/số liệu vào báo cáo.<br>- Chạy lại Playwright E2E xác nhận bản release cuối.<br>- Quay phần Demo Video cho luồng Thiết lập hệ thống & Vận hành suất chiếu. | Kết quả `autocannon` + Video Demo phần Vận hành/E2E. |
| **Thảo Nguyên** | - Hoàn thiện **Seed dữ liệu mẫu** phong phú (nhiều rạp, phim, suất chiếu, vé mẫu) & tài khoản demo cho đủ 5 vai trò.<br>- *(Tính năng mở rộng +10% nếu kịp)* Bổ sung cập nhật trạng thái ghế real-time qua **WebSocket** (nâng cấp từ polling).<br>- Quay phần Demo Video cho Soát vé Staff, Mailpit QR & Thống kê. | Seed hoàn chỉnh + *(WebSocket)* + Video ghép hoàn chỉnh $\le 15$ phút. |
