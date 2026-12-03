# Tổng quan Hệ thống — Cinema Ticket Booking System

> Tài liệu này được biên soạn bám sát 100% đặc tả học phần tại `đặc tả nội dung.md`, làm chuẩn kiến trúc chung cho cả 5 thành viên trong suốt 4 tuần phát triển.

---

## 1. Mục tiêu & Phạm vi sản phẩm

Xây dựng nền tảng đặt vé xem phim trực tuyến cho chuỗi rạp chiếu phim tại Việt Nam (**CineVN**), hỗ trợ:
* **Khách vãng lai (Guest) & Khách hàng (Customer):** Tìm phim/suất chiếu với gợi ý tự động (autocomplete), lọc theo rạp/ngày/định dạng (`2D`, `3D`, `IMAX`)/khung giờ; chọn ghế trực quan (`normal`, `vip`, `couple`) với trạng thái đồng bộ liên tục; chọn bắp nước; thanh toán qua dịch vụ giả lập; nhận vé điện tử có mã QR qua email; đặt vé không cần tài khoản (guest checkout); tra cứu và hủy vé theo chính sách bằng mã đặt chỗ.
* **Nhân viên rạp (Staff):** Soát vé (check-in) khán giả bằng mã đặt chỗ/QR và xem danh sách khán giả các suất chiếu thuộc cụm rạp được phân công.
* **Quản lý rạp (Manager):** Quyền của nhân viên + lập lịch/vận hành suất chiếu (`scheduled` $\rightarrow$ `on_sale` $\rightarrow$ `started` $\rightarrow$ `completed`), xem đặt chỗ và thống kê của cụm rạp mình.
* **Quản trị viên (Admin):** Toàn quyền quản lý cụm rạp, phòng chiếu & sơ đồ ghế, thể loại, phim, bảng giá, combo, suất chiếu, đặt chỗ, người dùng và báo cáo toàn hệ thống.

### Ràng buộc bắt buộc
* **Ngôn ngữ & Định dạng:** Giao diện tiếng Việt có dấu; mã nguồn, tên bảng, cột, endpoint, trường JSON đặt tên tiếng Anh. Thời gian hiển thị theo múi giờ `Asia/Ho_Chi_Minh` (`20/12/2026`, `19:30`), tiền tệ `VND` (`95.000 ₫`) qua `Intl`.
* **CSR vs SSR:** Ứng dụng chính là React SPA render phía client (không dùng Next.js hay React Router framework mode). SSR chỉ dùng cho **trang chia sẻ** (`/share/movies/:slug` trên `services/api`) phục vụ OpenGraph và đo đối chiếu hiệu năng CSR vs SSR trong báo cáo.

---

## 2. Kiến trúc tổng thể (SOA — 1 SPA + 3 Express Services)

```text
+-------------------------------------------------------------------+
|                     CLIENT (Browser - React 19 SPA)               |
|  React Router 8 (Data Router) | TanStack Query 5 | Flux Context   |
|  Tailwind CSS 4 + shadcn/ui | react-hook-form + zod | Recharts    |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST JSON (Bearer JWT 15m in RAM
                                  | + HttpOnly Refresh Cookie)
                                  v
+-------------------------------------------------------------------+
|               services/api (@cinema/api — Port 4000)              |
|  Core Business: Auth/RBAC, Rạp/Phòng/Phim/Suất chiếu, Đặt vé,      |
|  Giữ ghế (TTL + DB Lock), Soát vé, Thống kê, OpenAPI/Swagger UI,  |
|  SSR Share (/share/movies/:slug)                                  |
|  --> Database riêng: cinema_core (PostgreSQL 17, Knex 3)          |
+----------------+----------------------------------+---------------+
                 |                                  |
   [1] API Key   |                                  | [3] Service Token
  (timingSafeEq) |                                  |  Ed25519 (60s, aud, scope)
                 v                                  v
+----------------------------------+  +----------------------------------+
| services/payment (Port 4001)     |  | services/notification (Port 4002)|
| Thanh toán giả lập (OK/Fail/Exp) |  | Sinh QR Code + Render HTML Email |
| Phát Webhook ký HMAC-SHA256      |  | Gửi qua Nodemailer -> Mailpit    |
| -> Database: cinema_payment      |  | -> Database: cinema_notification |
+----------------+-----------------+  +----------------------------------+
                 |
   [2] Webhook HMAC-SHA256 (timestamp <= 5m + event_id chống replay)
                 +----------> POST /api/v1/webhooks/payment (services/api)
```

### Nguyên tắc tách dịch vụ & CSDL (Database-per-Service)
* Mỗi dịch vụ chỉ kết nối và đọc/ghi vào database riêng của mình (`cinema_core`, `cinema_payment`, `cinema_notification`), dùng user PostgreSQL riêng.
* Không truy cập chéo bảng giữa các dịch vụ; mọi giao tiếp liên dịch vụ đi qua REST API có timeout và mã truy vết `x-request-id`.

---

## 3. Công nghệ sử dụng (Tech Stack mặc định theo đặc tả)

| Thành phần | Công nghệ & Phiên bản trên repo |
| :--- | :--- |
| **Monorepo & Runtime** | Node.js `>= 22` (ESM `"type": "module"`), `npm` workspaces, JavaScript ES2023 + JSX |
| **Shared Package** | `@cinema/shared`: `zod` 4, quy tắc ghế lẻ, tính giá vé/combo, định dạng `Intl` |
| **Front-end (`apps/web`)** | React 19, Vite 8, React Router 8 (Data Router), TanStack Query 5, Tailwind CSS 4, shadcn/ui pattern, Recharts, `react-hook-form` + `@hookform/resolvers` |
| **Back-end (`services/*`)** | Express 5, Knex 3, PostgreSQL 17 (`pg`), `pino` + `pino-http` |
| **API Docs & Validate** | `zod` 4 + `@asteasolutions/zod-to-openapi` (OpenAPI 3.1), `swagger-ui-express`, `@redocly/cli` |
| **Bảo mật** | `bcrypt`, `jose` (HS256 Access JWT & Ed25519 Service Token), `cookie-parser`, `helmet`, `cors`, `express-rate-limit`, `compression` |
| **Email & QR** | `nodemailer`, `qrcode`, Mailpit (SMTP `:1025`, Web UI `:8025`) |
| **Kiểm thử** | `vitest`, `supertest`, `@testing-library/react`, `playwright` |
| **Triển khai** | Docker, Docker Compose, GitHub Actions CI, Vercel (SPA), Render / DigitalOcean (Services + PostgreSQL) |

---

## 4. Kiến trúc Front-end & Quản lý State

| Loại State | Nơi lưu trữ | Dữ liệu nắm giữ |
| :--- | :--- | :--- |
| **Server State** | TanStack Query 5 | Danh sách phim, lịch chiếu, sơ đồ trạng thái ghế (polling định kỳ), lịch sử đặt vé, dữ liệu thống kê |
| **URL State** | React Router 8 (`useSearchParams`, `loader`) | Từ khóa tìm kiếm `q`, bộ lọc `cinemaId`, `date`, `format`, `timeSlot`, `page`, `showtimeId`, `bookingCode` |
| **Flux Flow State** | `BookingContext` (`Context + useReducer`) | Suất chiếu đang đặt, ghế đã chọn, hạn giữ ghế `holdExpiresAt`, combo bắp nước, thông tin khách, bước checkout |
| **Auth Session** | `AuthContext` (RAM only) | Thông tin user và Access Token JWT 15 phút (tuyệt đối không lưu `localStorage`/`sessionStorage`) |
| **Local UI State** | `useState` | Trạng thái mở/đóng modal xác nhận, tooltip, trạng thái submit cục bộ |

---

## 5. Mô hình dữ liệu cốt lõi (3 Database tách biệt)

* **`cinema_core` (`services/api`):**
  * `users`, `refresh_tokens` (`token_hash`, `family_id`, `revoked_at`, `replaced_by`), `cinema_staff_assignments` (`user_id`, `cinema_id`).
  * `cinemas`, `screens`, `seats` (`row_label`, `col_number`, `seat_type`).
  * `genres`, `movies`, `movie_genres`, `pricing_rules`, `combos`.
  * `showtimes` (`status`: `scheduled` | `on_sale` | `started` | `completed`), `seat_holds` (`expires_at`), `bookings` (`booking_code`, `status`, `guest_*`, `total_amount`), `booking_seats` (`UNIQUE(showtime_id, seat_id)` cho vé hiệu lực), `booking_combos`, `processed_webhook_events`.
* **`cinema_payment` (`services/payment`):**
  * `payment_transactions` (`session_id`, `booking_ref`, `amount`, `status`, `idempotency_key`), `webhook_deliveries`.
* **`cinema_notification` (`services/notification`):**
  * `email_logs` (`recipient`, `template_type`, `status`, `request_id`, `error_message`).

---

## 6. Tiêu chuẩn Bảo mật, Kiểm thử & Hiệu năng (Mục 3 đặc tả)

1. **Bảo mật bắt buộc (Mục 3.1):**
   * JWT Access Token 15 phút lưu RAM, kiểm tra `alg: HS256`, `iss`, `aud`, `exp`.
   * Refresh Token ngẫu nhiên lưu hash trong DB, cookie `HttpOnly`, `Secure` (prod), `SameSite=Strict`, giới hạn `Path`; rotation + phát hiện reuse $\rightarrow$ thu hồi cả họ token (`401`).
   * RBAC `authorize` + `scopeToCinema` (trả `404` cho tài nguyên thuộc rạp khác).
   * Kiểm tra `Origin` trên `/auth/refresh` và `/auth/logout` (`403` nếu sai origin).
   * Rate limit toàn cục + nhạy cảm (`429`), body limit (`413`), `pageSize <= 100`, Postgres `statement_timeout = 5000ms`, timeout gọi giữa các dịch vụ.
   * Che PII khi tra cứu vé (`Cache-Control: no-store`), không trả `password_hash`/`token_hash`/stack trace.
2. **Kiểm thử bắt buộc (Mục 3.2):**
   * Unit test (Vitest): $\ge 8$ cases cho mỗi module thuần khiết (reducer đặt vé, quy tắc ghế lẻ, tính giá, HMAC/Ed25519, Zod).
   * Integration test (Supertest + DB test): thành công + lỗi (`400/401/403/404/409/422`) cho mọi endpoint chính; **coverage `services/api` $\ge 60\%$**.
   * Component test (RTL): Form, `SeatMap`, `DataTable`.
   * E2E (Playwright): 5 luồng nghiệp vụ chính chạy trên `docker compose up`.
3. **Hiệu năng (Mục 3.3):**
   * Bundle đầu SPA $\le 250$ KB (gzip) nhờ `React.lazy()`.
   * API danh sách `< 200ms`, API trạng thái ghế `< 100ms`, Lighthouse Desktop $\ge 80$.
