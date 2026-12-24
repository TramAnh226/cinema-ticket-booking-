# Đề xuất thống nhất Unit Test — Mục 3.2 (≥ 8 cases / module)

> Tài liệu đối chiếu theo Mục 3.2 (`docs/01-TONG-QUAN-HE-THONG.md`: tối thiểu **8 unit test** cho mỗi module thuần khiết) và mốc kiểm thử **24/12** (`docs/04-DIEU-CHINH-PHAN-CONG.md`).

---

## 1. Giải đáp 3 điểm cần thống nhất

### 1.1. Schema Zod tính chung hay từng module nghiệp vụ phải đạt ≥ 8 cases?
**Đề xuất: Tính theo từng module nghiệp vụ (mỗi module ≥ 8 cases), gom hợp lý các file có ít schema.**

- Nếu chỉ gộp chung cả `@cinema/shared` (81 test), khi kiểm tra theo từng thành viên hoặc đối chiếu sheet `Tasks` (≥ 10 task/người), những phần đang có 0–4 cases (`Auth/User: 3`, `Booking: 4`, `Seat Status: 0`) rất dễ bị đánh giá là chưa đủ 8 unit test cho module đó.
- Test Zod thuần chạy rất nhanh và không cần DB, mỗi module chỉ cần bổ sung thêm 1–5 cases là an toàn hoàn toàn.
- Để không xé quá nhỏ các file chỉ có 1–2 schema (như `Seat Status`), nhóm mình **gom theo module nghiệp vụ / file trong `packages/shared/src/schemas/`** sao cho mỗi nhóm đạt **≥ 8 cases**:
  - `Auth / User` (Trâm Anh)
  - `Payment Webhook` (Trâm Anh)
  - `Catalog & Poster` (Anh Thư — đã có 26 cases, tính chung 1 module và bổ sung `posterUploadSchema` cùng các schema chưa test trực tiếp trong `catalog.js`)
  - `Pricing & Combos` (Hoàng Nhi — hiện 7, thêm 1–2 cases)
  - `Seats` (Hoàng Nhi — hiện 7, thêm 1–2 cases)
  - `Booking` (Trọng Hiếu — hiện 4, thêm cho đủ ≥ 8 cases)
  - `Showtime Detail & Seat Status` (Trọng Hiếu — gộp `showtime.js` và `seat.js` thành 1 nhóm ≥ 8 cases)

---

### 1.2. Phân chia phần xác minh chữ ký & Zod (giữ nguyên #16, không làm trùng)

Nguyên tắc chung: **ai phụ trách luồng/code nào thì viết unit test thuần hàm cho phần đó**, tách rõ test unit thuần (gọi trực tiếp hàm / schema / middleware) khỏi test integration HTTP (`supertest`).

#### Phần xác minh chữ ký (HMAC & Ed25519)
- **Trâm Anh:**
  - **HMAC Core API** (`services/api/src/utils/webhookHmac.js`): viết unit test thuần trực tiếp cho `signPaymentWebhookPayload` và `verifyPaymentWebhookSignature` (≥ 8 cases: chữ ký hợp lệ với `Buffer`/chuỗi `rawBody`, thiếu từng trường `eventId`/`timestamp`/`signature`/`secret`, timestamp hết hạn > 5 phút cả quá khứ lẫn tương lai, timestamp không hợp lệ `NaN`, chữ ký sai độ dài, chữ ký sai nội dung cùng độ dài qua `timingSafeEqual`, chữ ký viết hoa/khoảng trắng, ranh giới đúng `300_000ms` vs `300_001ms`).
  - **Ed25519 đầu ký Core API** (`services/api/src/services/token.service.js`): viết unit test thuần cho `signNotificationServiceToken` (trả `null` khi thiếu PEM/placeholder, chuẩn hóa `\\n`, claim `alg: EdDSA`, `iss`, `aud`, `sub`, `exp: 60s`, `scope`).
- **Thảo Nguyên:**
  - **HMAC Payment** (`services/payment/src/utils/hmac.js`): bổ sung từ 7 lên ≥ 8–9 cases unit thuần cho `signWebhookPayload` / `verifyWebhookSignature`.
  - **Ed25519 Notification** (`services/notification/src/middlewares/serviceAuth.js`): viết module unit test thuần ≥ 8 cases cho `buildServiceTokenVerifier` (thiếu `Bearer`, thiếu/sai PEM → `503`/`401`, token hết hạn, sai `alg` như `HS256`, sai `iss`/`aud`, thiếu `scope: mail:send`, nhiều scope cách nhau bằng khoảng trắng, token hợp lệ gắn `req.serviceCaller`).

#### Phần Issue #16 (Anh Thư giữ nguyên phạm vi)
- Giữ nguyên #16 cho Anh Thư, không cần ôm thêm phần chữ ký:
  - `bookingReducer` (19 cases ✅)
  - `Quy tắc ghế lẻ` — `seat-rules.js` (11 cases ✅)
  - **Tính giá** (`calculateSeatPrice`, `calculateBookingTotal`, `getVietnamDayType`): hiện có 3–4 cases, Anh Thư bổ sung thêm để đạt ≥ 8 cases (làm tròn `Math.round`, truyền `seatMultipliers` tùy chỉnh, `basePrice = 0`, combo rỗng / số lượng `0`, ranh giới đổi ngày `23:59` ↔ `00:00` UTC+7 trong `getVietnamDayType`, chuẩn hóa chuỗi số từ DB).

---

### 1.3. Guest Checkout do Anh Thư hay Trọng Hiếu bổ sung unit test?

Trong `packages/shared/src/schemas/` hiện có 2 schema cho 2 đầu của luồng Guest:
1. `guestCheckoutInfoSchema` (cùng `bookingLookupSchema`) trong `packages/shared/src/schemas/index.js` — dùng trực tiếp ở form Checkout FE (`CheckoutContact.jsx`).
2. `bookingGuestSchema` (cùng `bookingLookupRequestSchema`) trong `packages/shared/src/schemas/booking.js` — dùng cho API `POST /bookings` & `POST /bookings/lookup`.

**Đề xuất chia dứt điểm để không giẫm chân nhau:**
- **Anh Thư** bổ sung unit test cho **`guestCheckoutInfoSchema`** (≥ 8 cases: `fullName` min/max/trim, `email` chuẩn hóa thường & lỗi định dạng, `phone` đầu `0`/`+84`/sai đầu số/sai độ dài, thiếu trường bắt buộc).
- **Trọng Hiếu** bổ sung unit test cho **`bookingGuestSchema`** và **`bookingLookupRequestSchema`** trong nhóm unit test `Booking` phía API/shared.

---

## 2. Bảng phân công chi tiết & gợi ý file (tránh conflict Git)

| Thành viên | Module còn thiếu / cần bổ sung | Hiện có | Mục tiêu | File test đề xuất (tách riêng theo module) |
|---|---|---|---|---|
| **Anh Thư** | `Tính giá` (`calculateSeatPrice`, `calculateBookingTotal`, `getVietnamDayType`) | 3 | ≥ 8 | `packages/shared/test/pricing-calc.test.js` |
| **Anh Thư** | Zod: `Guest Checkout` (`guestCheckoutInfoSchema`) | 0 | ≥ 8 | `packages/shared/test/guest-checkout.test.js` |
| **Anh Thư** | Zod: `Catalog & Poster` (tính chung 1 module; bổ sung `posterUploadSchema`, `genreListQuerySchema`, response/suggestion schemas còn thiếu) | 26 | ≥ 8 (đã đạt, bổ sung phần thiếu) | `packages/shared/test/catalog.test.js` |
| **Trâm Anh** | `HMAC Core API` (`webhookHmac.js`) | 0 | ≥ 8 | `services/api/test/webhook-hmac.unit.test.js` |
| **Trâm Anh** | `Ed25519` phía ký (`signNotificationServiceToken`) | 0 | ≥ 8 | `services/api/test/token-service.unit.test.js` |
| **Trâm Anh** | Zod: `Auth/User` + `Payment Webhook` (`paymentWebhookSchema`) | 3 / 0 | ≥ 8 mỗi nhóm | `packages/shared/test/auth-user.test.js`, `packages/shared/test/payment-webhook.test.js` |
| **Thảo Nguyên** | `HMAC Payment` (`services/payment/src/utils/hmac.js`) | 7 | ≥ 8–9 | `services/payment/test/hmac.unit.test.js` (hoặc bổ sung trong `payment.test.js`) |
| **Thảo Nguyên** | `Ed25519 Notification` (`serviceAuth.js`) | 0 | ≥ 8 | `services/notification/test/service-auth.unit.test.js` |
| **Thảo Nguyên** | Zod: `Payment`, `Notification`, `Staff Check-in` | 0 | ≥ 8 mỗi nhóm | `services/payment/test/`, `services/notification/test/`, `packages/shared/test/staff-checkin-schema.test.js` |
| **Trọng Hiếu** | Zod: `Booking` (`booking.js`) + `Showtime Detail & Seat Status` (`showtime.js`, `seat.js`) | 4 / 0 | ≥ 8 mỗi nhóm | `packages/shared/test/booking.test.js`, `packages/shared/test/showtime.test.js` |
| **Hoàng Nhi** | Zod: `Pricing/Combo` + `Seats` | 7 / 7 | ≥ 8 mỗi nhóm | `packages/shared/test/pricing-combos.test.js`, `packages/shared/test/seats.test.js` |

---

## 3. Lưu ý phối hợp để merge nhanh trong ngày 24/12
- Tránh sửa chéo cùng lúc vào `packages/shared/test/shared.test.js` — các phần mới nên đặt ở file test riêng theo module như bảng trên để tránh conflict.
- Phân biệt rõ trong báo cáo/PR: **Unit test thuần** (không cần Express/Supertest/DB) đặt tách biệt khỏi **Integration test** để khớp tiêu chí Mục 3.2.
