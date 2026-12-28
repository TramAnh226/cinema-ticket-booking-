# Playwright E2E Test Suite (5 Luồng Nghiệp Vụ Chính)

Bộ kiểm thử End-to-End bằng Playwright chạy trên toàn bộ hệ thống Docker Compose (`web:5173`, `api:4000`, `payment:4001`, `notification:4002`, `mailpit:8025`, `postgres:5432`).

## 5 luồng được kiểm thử

1. **`e2e/01-customer-booking-payment-qr.spec.js`**: Customer đăng ký mới → đọc link xác thực email từ Mailpit → đăng nhập → chọn ghế → Checkout → thanh toán thành công trên Payment Sandbox → nhận webhook xác nhận → xem vé QR (không che PII), kiểm tra `/my-bookings` và email vé trên Mailpit.
2. **`e2e/02-guest-checkout-retry-lookup-cancel.spec.js`**: Guest không đăng nhập → chọn ghế → Checkout → giả lập thanh toán thất bại → tra cứu bằng mã đặt chỗ + email (xác minh che PII) → tạo lại phiên thanh toán mới → thanh toán thành công → hủy vé trước giờ chiếu ≥ 2 giờ → xác nhận ghế giải phóng về `available` và có email hủy vé trên Mailpit.
3. **`e2e/03-seat-hold-concurrency-lone-seat.spec.js`**: Kiểm tra quy tắc ghế lẻ (E2) chặn nút tiếp tục trên UI + 2 trình duyệt độc lập kiểm chứng giữ ghế đồng thời và mã lỗi `409` khi tranh chấp ghế.
4. **`e2e/04-staff-checkin-cinema-scope.spec.js`**: Chặn Guest & Customer vào `/staff/check-in`; khi cấu hình `E2E_STAFF_EMAIL` / `E2E_STAFF_PASSWORD` sẽ kiểm thử soát vé Staff và chặn soát trùng lần 2.
5. **`e2e/05-admin-rbac-and-ssr-share.spec.js`**: Kiểm tra `/health` của cả 3 SOA services, `/api-docs` Swagger UI, chặn route bảo vệ `/my-bookings` & `/admin`, và xác minh SSR `/share/movies/:slug` có đầy đủ thẻ OpenGraph (`og:title`, `og:description`) khớp trang chi tiết phim SPA.

## Cách chạy trên local

### 1. Khởi động toàn bộ stack Docker Compose & nạp dữ liệu mẫu

```bash
docker compose up -d --build
docker compose exec api ./node_modules/.bin/knex seed:run --knexfile services/api/src/db/knexfile.js
```

> Lưu ý: Đảm bảo đã tạo khóa Ed25519 trong `.env` (`node scripts/generate-ed25519-keys.mjs`) để `api` gửi được email xác thực, email vé QR và email hủy vé sang `notification` → `mailpit`.
>
> Bộ E2E tự động đọc header `Retry-After` và chờ qua cửa sổ rate-limit nếu gặp HTTP `429` trên các endpoint xác thực (`register`, `verify-email`, `login`, `refresh`) khi chạy liên tiếp trên cấu hình Docker Compose mặc định (10 req/IP/phút).

### 2. Cài trình duyệt Chromium cho Playwright (chạy 1 lần)

```bash
npx playwright install chromium
```

### 3. Chạy bộ E2E

```bash
npm run test:e2e
```

Có thể ghi đè địa chỉ dịch vụ hoặc bổ sung tài khoản Staff/Admin qua biến môi trường:

```bash
E2E_BASE_URL=http://localhost:5173 \
E2E_API_URL=http://localhost:4000/api/v1 \
E2E_PAYMENT_URL=http://localhost:4001 \
E2E_NOTIFICATION_URL=http://localhost:4002 \
E2E_MAILPIT_URL=http://localhost:8025 \
E2E_STAFF_EMAIL=staff@demo.cinema.local \
E2E_STAFF_PASSWORD=CinemaDemo@2026 \
E2E_ADMIN_EMAIL=admin@demo.cinema.local \
E2E_ADMIN_PASSWORD=CinemaDemo@2026 \
npm run test:e2e
```
