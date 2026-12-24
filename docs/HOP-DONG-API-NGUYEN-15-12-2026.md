# Hợp đồng API: phần của Nguyên

> **Phạm vi:** Payment Service, phát webhook Payment, Notification Service, QR/Soát vé, SSR trang chia sẻ và seed dữ liệu mẫu theo phân công. Tài liệu ghi lại các điểm đã thống nhất trong trao đổi nhóm đến 15/12/2026; các điểm còn chờ Nguyên hoặc thành viên liên quan xác nhận được đánh dấu riêng, không coi đề xuất là quyết định cuối.

## 0. Trạng thái xác nhận

| Mục | Nội dung | Trạng thái |
| :-- | :-- | :-- |
| 1 | Quy ước API chung và tên trường | Đã thống nhất |
| 2 | Tạo Payment Session | Hợp đồng request/response đã thống nhất; chiến lược key cho lần thanh toán mới cần chốt |
| 3 | Idempotency của Payment | Quy tắc chung đã thống nhất; cách sinh UUID v5 cho từng payment attempt cần chốt |
| 4 | Webhook Payment | Đã thống nhất header, chữ ký, payload, retry và xử lý late payment |
| 5 | Notification và QR | Đã thống nhất template, payload, response, idempotency và retry |
| 6 | Check-in | Quy tắc nghiệp vụ đã nêu; chờ xác nhận API/hàm tích hợp cuối cùng |
| 7 | SSR poster | Đã thống nhất nguyên tắc; host Cloudinary cụ thể chờ Nhi cung cấp |
| 8 | Seed | Đã thống nhất chờ migration Booking mới trước khi seed các bảng Booking |
| 9 | Các điểm chờ xác nhận | Xem mục 9 |

## 1. Quy ước chung

- JSON request/response và query params dùng camelCase; tên cột CSDL dùng snake_case; endpoint dùng kebab-case và prefix `/api/v1`.
- ID tài nguyên là UUID dạng chuỗi; enum giữ nguyên giá trị DB, ví dụ `on_sale`.
- Thời gian là ISO 8601 UTC; tiền là số nguyên VNĐ.
- API liên dịch vụ Payment và Notification trả object trực tiếp, không bọc `{ data }`.
- Lỗi dùng `{ error: { code, message, details?, requestId } }`; lỗi validation có `details.fieldErrors`.
- `POST` tạo tài nguyên trả `201` và `Location`; lỗi dữ liệu đọc được nhưng không hợp lệ trả `422`; lỗi xung đột trả `409`.
- Không đưa API key, service token, webhook secret hoặc Cloudinary secret vào frontend hay repository.

## 2. Payment Session

**Core API → Payment Service**

### 2.1 Tạo phiên

`POST /api/v1/payments/sessions`

- Header: `x-api-key`, `Idempotency-Key`.
- Core API là bên duy nhất gọi Payment; không gọi endpoint này từ browser.
- Body:

```json
{
  "bookingRef": "0fc36fee-1956-4a16-b33d-f6fc0a150eb5",
  "bookingCode": "K7M4Q9XT2P",
  "amount": 280000,
  "currency": "VND",
  "returnUrl": "https://client.example/lookup?bookingCode=K7M4Q9XT2P"
}
```

- `bookingRef` là `bookingId` UUID để webhook tra đơn; `bookingCode` chỉ dùng hiển thị và tra cứu.
- `amount` là số nguyên dương; `currency` chỉ nhận `"VND"`.
- `returnUrl` phải thuộc `CLIENT_ORIGIN`; URL ngoài origin bị từ chối bằng `422` để tránh open redirect.
- Thời hạn phiên mặc định 10 phút.
- Thành công `201 Created`, object trực tiếp:

```json
{
  "sessionId": "payment-session-uuid",
  "bookingRef": "0fc36fee-1956-4a16-b33d-f6fc0a150eb5",
  "paymentUrl": "https://payment.example/pay/...",
  "expiresAt": "2026-12-17T12:10:00Z"
}
```

- Trang `returnUrl` không xác nhận thanh toán thành công. Core lấy trạng thái chính thức từ webhook; trang tra cứu đọc trạng thái thực tế sau khi xác thực quyền tra cứu. `pending_payment` vẫn hiển thị đang chờ.
- `returnUrl` do Core tạo theo dạng `/lookup?bookingCode=<bookingCode>`. Nếu đơn đã tạo nhưng chưa có `paymentUrl`, Hiếu dự kiến cung cấp `POST /bookings/:id/payment-sessions` để Core lấy/tạo phiên cho đúng booking.

### 2.2 Idempotency Payment

- Phạm vi key: caller + thao tác + `Idempotency-Key`; key được Core gửi là UUID.
- Cùng key và cùng body: trả lại status/response đã lưu.
- Cùng key nhưng body khác: `422`; cùng key đang được xử lý: `409`.
- Kết quả hoàn tất lưu 24 giờ.
- Hiếu đề xuất: session đang `pending` thì trả session hiện tại; session `failed` hoặc `expired` thì tạo session mới.
- Để vừa retry idempotent vừa tạo được attempt mới, lần thử thanh toán mới cần key mới; retry cùng attempt phải giữ key cũ. Cách sinh UUID v5 cho key theo `bookingId` và định danh payment attempt chưa được chốt ở trao đổi hiện có (xem mục 9).

## 3. Webhook Payment

**Payment Service → Core API**

### 3.1 Endpoint và xác thực

- Đích: `${CORE_API_INTERNAL_URL}/api/v1/webhooks/payment`.
- Header:
  - `X-Event-Id`: mã sự kiện.
  - `X-Timestamp`: Unix time mili giây.
  - `X-Signature`: HMAC-SHA256 hex thuần, không có tiền tố `sha256=`.
- Chuỗi ký chính xác:

```text
timestamp.eventId.rawBody
```

- Secret: `PAYMENT_WEBHOOK_SECRET`.
- Lệch timestamp tối đa 5 phút; so sánh chữ ký constant-time.
- Gửi đúng raw body đã ký, không parse rồi serialize lại trước khi gửi. `eventId` trong body phải khớp `X-Event-Id`.

### 3.2 Payload

```json
{
  "eventId": "evt_01...",
  "type": "payment.succeeded",
  "sessionId": "payment-session-uuid",
  "bookingRef": "0fc36fee-1956-4a16-b33d-f6fc0a150eb5",
  "amount": 280000,
  "currency": "VND",
  "occurredAt": "2026-12-17T12:05:00Z"
}
```

`type` nhận `payment.succeeded`, `payment.failed` hoặc `payment.expired`. `bookingRef` là `bookingId`, không phải `bookingCode`.

### 3.3 Retry và kết quả phía Core

- Tổng tối đa 6 lần gửi: lần đầu và 5 lần retry.
- Khoảng cách retry: 1 giây, 5 giây, 30 giây, 2 phút, 10 phút; timeout mỗi lần 5 giây.
- Chỉ retry lỗi mạng, `429` và `5xx`; không retry `4xx`.
- Retry giữ nguyên `eventId` và body; mỗi lần tạo timestamp và chữ ký mới.
- Core trả `200` khi xử lý thành công hoặc event trùng. Sai chữ ký/thiếu header/hết hạn trả `401`; sai schema, event ID hoặc amount trả `422`; không có booking trả `404`.
- `payment.failed` không đổi trạng thái booking để khách có thể thử lại khi còn hạn.
- `payment.expired` hết hạn phiên chưa thanh toán.
- Nếu `payment.succeeded` đến khi booking đã `expired` hoặc `cancelled`: không khôi phục trạng thái; ghi log `LATE_PAYMENT` với `sessionId`, `bookingId`, `amount`, `eventId`; trả `200` để dừng retry và xử lý hoàn tiền thủ công.
- Job hết hạn có grace period cấu hình bằng environment variable, mặc định 60 giây (theo đề xuất của Hiếu). Grace period này ngắn hơn chuỗi retry tối đa; late payment vẫn phải được ghi nhận như trên.
- Ghi chính sách retry trong tài liệu và OpenAPI.

## 4. Notification và QR

**Core API (Trâm Anh gọi) → Notification Service (Nguyên phụ trách)**

### 4.1 Endpoint và xác thực

- `POST /api/v1/notifications/send`.
- Header `Authorization: Bearer <service token EdDSA>`; token hiệu lực tối đa 60 giây.
- Body: `{ "template": "...", "to": "...", "data": { ... } }`.
- Thành công: `202 { "accepted": true, "emailLogId": "..." }`.
- Sai schema trả `422 VALIDATION_ERROR`.
- Escape toàn bộ nội dung động trước khi render HTML.

### 4.2 Template và dữ liệu

| Template | `data` |
| :-- | :-- |
| `ticket-issued` | `fullName`, `bookingCode`, `movieTitle`, `cinemaName`, `screenName`, `startsAt`, `seats[]`, `combos[{ name, quantity }]`, `totalAmount`, `qrPayload` |
| `booking-cancelled` | `fullName`, `bookingCode`, `movieTitle`, `startsAt`, `seats[]`, `cancelledAt`, `refundNote` (tùy chọn) |

- `startsAt` là ISO 8601 UTC; email định dạng sang giờ Việt Nam.
- `totalAmount` là số nguyên VNĐ.
- `qrPayload` đúng bằng `bookingCode`; sinh QR từ chuỗi này.
- `bookingCode` là chuỗi chữ/số in hoa, 8–16 ký tự; ví dụ `DEMO0001`.
- Màn Soát vé đọc cùng chuỗi, chuẩn hóa `trim().toUpperCase()`.

### 4.3 Idempotency và retry

- Notification nhận `Idempotency-Key` dạng UUID v5 xác định từ `bookingId + template`. Cùng booking và template phải cho cùng key kể cả sau khi service restart.
- Cần dùng cùng namespace và cách ghép chuỗi ổn định ở caller và service.
- Cùng key/cùng body: trả lại đúng `202` và `emailLogId` đã lưu, không gửi email lại.
- Cùng key/khác body: `422`; request đang xử lý: `409`; kết quả lưu 24 giờ.
- `502 EMAIL_SEND_FAILED` chỉ cho phép gửi lại khi chắc chắn SMTP chưa nhận thư. Nếu kết quả không rõ, trả `502 EMAIL_DELIVERY_UNCERTAIN`; retry cùng key trả `409 EMAIL_DELIVERY_UNCERTAIN` và cần đối chiếu SMTP. Xem [khôi phục idempotency](SOA-IDEMPOTENCY-RECOVERY.md).
- Trâm Anh gửi sau khi commit booking, timeout 5 giây, tối đa 3 lần retry sau lần đầu với khoảng cách 1, 5, 30 giây; chỉ retry lỗi mạng, `429`, `5xx`, luôn giữ cùng key.
- Gửi email lỗi chỉ ghi log, không rollback booking đã `confirmed`.

## 5. Check-in

- Chỉ booking `confirmed` được chuyển sang `checked_in`; `checked_in`, `cancelled`, `expired` là trạng thái cuối.
- Không cập nhật bảng `bookings` trực tiếp; dùng hàm chuyển trạng thái chung của Hiếu.
- Hiếu đề xuất lời gọi:

```js
applyBookingTransition(trx, {
  bookingId,
  to: 'checked_in',
  actor: 'staff',
});
```

- Phạm vi rạp lấy từ suất chiếu qua `scopeToCinema`; không cho nhân viên check-in booking thuộc rạp khác.
- QR chứa `bookingCode`; lookup chuẩn hóa mã trước khi tìm booking.
- Hiếu đã ghi nhận cần bổ sung `checked_in` vào constraint trạng thái trong DB. Tên hàm và API lookup staff cần đối chiếu với migration/code mới trước khi tích hợp.

## 6. SSR poster

- Hoàn thiện `/share/movies/:slug`: đọc phim từ DB, render title/description và Open Graph metadata, gồm `og:image` khi poster hợp lệ.
- Hỗ trợ poster nội bộ `/images/movies/...`; đổi thành URL tuyệt đối bằng `CLIENT_ORIGIN`.
- Hỗ trợ HTTPS từ đúng Cloudinary host được cho phép; không chấp nhận URL HTTPS tùy ý.
- Escape dữ liệu trước khi render HTML/metadata; kiểm host trước khi đưa URL vào `og:image`.
- Dùng chung allowlist Cloudinary với validation `posterUrl` của Thư để SSR và API không lệch quy tắc.
- Poster URL Cloudinary được quản lý qua backend; không đưa credential Cloudinary ra client.

## 7. Seed dữ liệu

- Chờ Hiếu gửi migration/schema Booking mới rồi mới seed `bookings`, `booking_seats`, `booking_combos`.
- Bao gồm booking demo `confirmed`, mã `DEMO0001`; tạo các quan hệ và cột theo schema mới (bao gồm `booking_seats.active` và `seat_price` nếu migration xác nhận).
- Không nhập tay giá: lấy theo `pricing_rules` của Nhi (`format`, `day_type`).
- Seed suất tương lai có nhiều định dạng và ít nhất một suất cuối tuần; số tiền là số nguyên VNĐ.
- Phối hợp Nhi nếu cần phòng có lối đi/nhảy số cột để kiểm thử quy tắc ghế lẻ.

## 8. Kiểm tra khi triển khai

- Payment: xác thực input, open redirect, UUID/key, retry cùng phiên pending, phiên mới sau failed/expired, return URL và status/response idempotent.
- Webhook: chữ ký trên raw bytes, timestamp ms, event trùng, header/body event ID không khớp, amount/currency sai, timeout và các nhánh retry; xác minh late payment không khôi phục booking.
- Notification: schema hai template, escape HTML, UUID v5 ổn định, request trùng/đồng thời, lỗi gửi và response `202`.
- QR/check-in: QR payload bằng bookingCode, chuẩn hóa đầu vào, chỉ `confirmed` check-in được, scope đúng rạp.
- SSR: ảnh nội bộ, Cloudinary host được phép, host không được phép, dữ liệu có ký tự HTML đặc biệt và phim không tồn tại.
- Seed: chạy sau migration, booking demo có thể tra cứu và mã QR khớp bookingCode.

## 9. Còn chờ xác nhận

| Điểm | Chờ ai | Ghi chú |
| :-- | :-- | :-- |
| Quy tắc chính xác tạo UUID v5 cho Payment `Idempotency-Key` | Nguyên, Hiếu | Cần phân biệt retry cùng attempt với lần tạo session mới sau `failed`/`expired`; gợi ý đưa payment attempt vào tên key, nhưng chưa được xác nhận. |
| UUID v5 Notification: namespace và cách ghép input | Nguyên, Trâm Anh | Đã thống nhất dựa trên `bookingId + template`; cần thống nhất encoding/namespace cụ thể để hai service sinh cùng UUID. |
| Idempotency processing record: TTL 60 giây và cách handler ghi kết quả trong transaction | Nguyên, Trâm Anh, Hiếu | Hiếu đề nghị processing trước handler, handler tự quản lý transaction và middleware lưu kết quả sau handler; timeout/crash sau 60 giây cần đối chiếu với middleware chung của Trâm Anh. |
| Tên/hợp đồng cuối của hàm transition và API lookup check-in | Hiếu, Nguyên | Hiếu đề xuất `applyBookingTransition`; xác nhận tên/export và query staff theo code/migration mới. |
| Cloudinary hostname chính xác | Nhi | Cần `cloud_name`/host để cấu hình allowlist SSR, đồng bộ với schema của Thư. |
| Commit migration Booking mới | Hiếu | Chờ trước khi tạo seed booking, booking seats và combos. |
