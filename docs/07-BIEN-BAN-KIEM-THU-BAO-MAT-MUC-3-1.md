# Biên bản Kiểm thử & Khắc phục Bảo mật — Mục 3.1 (Issue #14)

- **Người thực hiện:** Nguyễn Ngọc Trâm Anh (`@TramAnh226`)
- **Nhánh:** `test/tramanh-security-audit`
- **Ngày thực thi:** 25/12/2026
- **Đối chiếu:** `docs/01-TONG-QUAN-HE-THONG.md` (Mục 3.1 — 9 hạng mục bảo mật), rà soát #14 trên `main@7b72407`.

---

## 1. Các điểm khắc phục bảo mật & kiến trúc (Follow-up rà soát #14)

1. **Fail-fast cấu hình Production (`services/api/src/config/env.js`, `packages/shared/src/env.js`):**
   - `services/api/src/config/env.js` bổ sung `validateProductionServiceKey` (`.superRefine`) yêu cầu `SERVICE_TOKEN_PRIVATE_KEY_PEM` trong `production` phải là khóa riêng Ed25519 chuẩn PKCS#8 (`-----BEGIN PRIVATE KEY-----`), từ chối chuỗi rỗng, placeholder hoặc khóa loại khác (EC/RSA).
   - `packages/shared/src/env.js` bổ sung `extractUrlPassword` kiểm tra mật khẩu trong `*_DATABASE_URL`; môi trường `production` sẽ ném `Insecure production environment configuration` kể cả khi DB URL trỏ tới host khác `localhost` nhưng vẫn giữ mật khẩu dev mặc định (`core_dev_pass`, `payment_dev_pass`, `notification_dev_pass`).
2. **Gom cập nhật trạng thái `bookings` về `booking.model.js` (`webhook.model.js` → `booking.model.js`):**
   - Chuyển `markPendingPaymentSessionExpired` (`markBookingPaymentSessionExpired`, dùng chung helper nội bộ `updateBookingPaymentSessionOutcome` với `markBookingPaymentSessionFailed`) và `syncBookingPaymentSessionAfterTransition` từ `services/api/src/models/webhook.model.js` sang `services/api/src/models/booking.model.js`, loại bỏ toàn bộ `UPDATE bookings` trực tiếp trong `webhook.model.js`.
3. **Đẩy gửi email xác thực sang hàng đợi nền (`auth.controller.js`, `notification.client.js`):**
   - Thêm `enqueueVerificationEmail` vào `notification.client.js` và cập nhật `register`, `resendVerification` trong `auth.controller.js` gọi bất đồng bộ qua hàng đợi nền (tương tự `forgotPassword`), tránh treo HTTP request khi Notification chậm hoặc lỗi.
4. **Chuẩn hóa response 403 CSRF Origin có `requestId` (`services/api/src/middlewares/security.js`):**
   - `verifyCookieOrigin` chuyển sang gọi `next(new AppError(403, 'FORBIDDEN_ORIGIN', ...))` thay vì `res.status(403).json(...)` trực tiếp, bảo đảm mọi phản hồi `403` đi qua `errorHandler` đều có `requestId`.

---

## 2. Kết quả kiểm thử 9 hạng mục bảo mật (Mục 3.1)

| STT | Hạng mục kiểm thử (Mục 3.1) | Cơ chế & Phạm vi kiểm chứng | Bằng chứng / Test | Kết quả |
|---|---|---|---|---|
| 1 | **JWT tamper / expired / `alg:none` / thu hồi phiên** | Access JWT HS256 (15p) kiểm tra `alg`, `iss`, `aud`, `exp`, `token_version`, `is_active`; từ chối token sửa payload, `alg:none`, hết hạn và phiên cũ với `401`. | `services/api/test/security-audit.test.js` (Case 1), `services/api/test/auth.test.js` | **Đạt** |
| 2 | **Refresh Token reuse detection & Cookie flags** | Cookie `cinema_refresh_token` gắn `HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth` (`COOKIE_SECURE` mặc định `true` ở `production` nếu không đặt tường minh `COOKIE_SECURE=false`); rotation token và phát hiện reuse trả `401 REFRESH_TOKEN_REUSED` kèm thu hồi toàn bộ `family_id`. | `services/api/test/security-audit.test.js` (Case 2), `services/api/test/auth.test.js`, `services/api/test/app.test.js` | **Đạt** |
| 3 | **RBAC & Anti-IDOR (`scopeToCinema`)** | `authorize` trả `403` cho role không hợp lệ (`staff`/`customer`); `scopeToCinema` trả `404 NOT_FOUND` khi `manager`/`staff` truy cập tài nguyên thuộc cụm rạp khác. | `services/api/test/security-audit.test.js` (Case 3), `services/api/test/staff-checkin.test.js`, `services/api/test/analytics.test.js` | **Đạt** |
| 4 | **SQL Injection & XSS escaping** | Truy vấn Knex tham số hóa; Zod schema chặn payload SQLi (`400`/`422`); SSR `/share/movies/:slug` escape HTML (`escapeHtml`) và `notification` escape HTML email template. | `services/api/test/security-audit.test.js` (Case 4), `services/notification/test/notification.test.js` | **Đạt** |
| 5 | **CSRF Origin / Referer trên Cookie endpoints** | `verifyCookieOrigin` + CORS chặn `Origin` / `Referer` lạ tới `/api/v1/auth/refresh` và `/api/v1/auth/logout` với `403` kèm `requestId`. | `services/api/test/security-audit.test.js` (Case 5), `services/api/test/app.test.js` | **Đạt** |
| 6 | **Rate Limit (`429`) & Body Size Limit (`413`)** | Vượt ngưỡng request trả `429 RATE_LIMITED` + header `Retry-After`; payload JSON vượt `100kb` (route thường) hoặc `512kb` JSON / `350 KiB` ảnh (poster) trả `413 PAYLOAD_TOO_LARGE`. | `services/api/test/security-audit.test.js` (Case 6), `services/api/test/app.test.js`, `services/api/test/booking.test.js` | **Đạt** |
| 7 | **HMAC Webhook & Ed25519 Service Token** | Webhook `/api/v1/webhooks/payment` dùng `timingSafeEqual`, chặn timestamp quá 5 phút (`401 WEBHOOK_TIMESTAMP_EXPIRED`) và chữ ký sai (`401 INVALID_WEBHOOK_SIGNATURE`); Service Token bắt buộc `EdDSA`, `iss`, `aud`, `exp <= 60s`, `scope: mail:send`. | `services/api/test/security-audit.test.js` (Case 7), `services/api/test/webhook-notification.test.js`, `services/notification/test/service-auth-lifetime.test.js` | **Đạt** |
| 8 | **Che PII, `no-store` & không lộ Stack Trace / Secret** | `maskEmail`/`maskPhone`/`maskFullName` che PII tra cứu; `Cache-Control: no-store` trên dữ liệu cá nhân; không trả `password_hash`/`token_hash`; lỗi `500` không lộ SQL hay `stack`; `pino` `redact` loại bỏ header/token nhạy cảm khỏi log. | `services/api/test/security-audit.test.js` (Case 8), `services/api/test/app.test.js`, `services/payment/test/runtime-security.test.js`, `services/notification/test/runtime-security.test.js` | **Đạt** |
| 9 | **`npm audit` & Quét Secret trong `apps/web/dist/` + Env Prod** | `npm audit --omit=dev --audit-level=high` (`0 vulnerabilities`); build production `@cinema/web` (`2.98s`, entry gzip `215.96 kB <= 250 KB`) quét toàn bộ `apps/web/dist/` không có private key/secret dev; `loadEnv` fail-fast khi cấu hình production không an toàn. | `services/api/test/app.test.js`, lệnh `npm audit --omit=dev --audit-level=high` và scan `apps/web/dist/` | **Đạt** |

---

## 3. Lệnh kiểm tra thực tế

- `npm test --workspace=@cinema/api -- test/security-audit.test.js`: **8/8 pass**
- `npm audit --omit=dev --audit-level=high`: **found 0 vulnerabilities**
- `npm run build --workspace=@cinema/web`: **built in 2.98s**, quét `apps/web/dist/`: **0 secret patterns**
