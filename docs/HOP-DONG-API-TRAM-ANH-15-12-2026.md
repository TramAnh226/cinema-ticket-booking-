# Hợp đồng API: phần của Trâm Anh

> **Phạm vi:** chỉ gồm các phần Trâm Anh cung cấp hoặc phụ trách đã được bên dùng xác nhận trong trao đổi nhóm; những chỗ không phụ thuộc Hiếu và Nguyên thì không chờ hai bạn. Chỗ chưa xác nhận nằm ở mục 9 và không chặn việc làm của Trâm Anh. Tên endpoint, header, mã lỗi lấy theo trao đổi nhóm và theo code trên `main` (Tuần 1).

## 0. Trạng thái xác nhận

| Mục | Nội dung | Đã xác nhận bởi | Ghi chú |
| :-- | :-- | :-- | :-- |
| 1 | Quy ước chung và mã lỗi | Thư, Hiếu, Nguyên, Nhi | Đã thống nhất |
| 2 | Guest session | Thư, Hiếu | Hiếu đồng ý lưu `guest_token_hash` trực tiếp trên hold |
| 3 | Xác định chủ sở hữu và chuỗi middleware | Thư, Hiếu | Chỉ Customer và Guest được giữ ghế |
| 4 | Middleware idempotency | Thư (cơ chế `record`), Hiếu (quy tắc chung) | Hiếu chưa xác nhận cách gọi `record` trong Booking |
| 5 | Webhook thanh toán (phía nhận) | Nguyên (đề xuất), Hiếu, Nhi | `currency` chờ Nguyên |
| 6 | Notification client | Nguyên, Hiếu | Tên trường chi tiết xem mục 6.3 |
| 7 | Giới hạn JSON và parser | Thư | Đã có patch `json-body-poster.patch` |
| 8 | Response Auth hiện có | Thư (giữ riêng, trả object trực tiếp) | Mô tả theo code trên `main` |
| 9 | Hành vi cung cấp cho Soát vé | Chưa ai xác nhận | Mô tả code hiện có |

## 1. Quy ước chung

- JSON request/response và query params dùng camelCase; CSDL snake\_case; endpoint kebab-case, danh từ số nhiều, prefix `/api/v1`.
- ID tài nguyên là UUID dạng chuỗi; enum giữ theo DB (ví dụ `on_sale`); thời gian ISO 8601 UTC; tiền là số nguyên VNĐ.
- Thành công: một tài nguyên hoặc danh sách không phân trang trả `{ data }`; danh sách phân trang trả `{ data, pagination }` gồm `page`, `pageSize` (tối đa 100), `total`, `totalPages`. Ngoại lệ: Auth, Webhook và Notification giữ hợp đồng riêng, trả object trực tiếp.
- Lỗi (mọi service): `{ error: { code, message, details?, requestId } }`.
- Lỗi validation: `details.fieldErrors` dùng khóa phẳng (`guest.email`, `combos.0.quantity`), lỗi ở gốc nằm trong `details.formErrors`.
- Status: 400 JSON sai cú pháp, params hoặc query không hợp lệ; 422 body đọc được nhưng sai schema hoặc vi phạm quy tắc dữ liệu; 409 xung đột trạng thái; POST tạo tài nguyên 201 kèm `Location`; DELETE thành công 204 không body; rate limit 429 kèm `Retry-After`.
- CORS: `allowedHeaders` thêm `Idempotency-Key` và `X-Guest-Token`; `exposedHeaders` gồm `Location`, `Retry-After`, `x-request-id`.
- Log: ẩn `x-guest-token` (cùng `authorization`, `cookie`, `x-api-key`); không bao giờ ghi Guest token gốc.
- IP: đặt `trust proxy` trước khi deploy để rate limit theo IP đúng.

### 1.1 Mã lỗi do middleware dùng chung sinh ra

| Mã | HTTP | Khi nào |
| :-- | :-- | :-- |
| `MALFORMED_JSON` | 400 | JSON sai cú pháp (trước đây rơi vào 500) |
| `VALIDATION_ERROR` | 422 (body), 400 (params, query) | Sai schema |
| `PAYLOAD_TOO_LARGE` | 413 | Body vượt giới hạn của route |
| `RATE_LIMITED` | 429 | Vượt rate limit; luôn kèm `requestId` và `Retry-After` |
| `UNAUTHORIZED` | 401 | Thiếu thông tin xác thực |
| `INVALID_TOKEN` | 401 | JWT sai, hết hạn hoặc bị giả |
| `GUEST_TOKEN_INVALID` | 401 | Guest token không hợp lệ |
| `GUEST_TOKEN_EXPIRED` | 401 | Guest token hết hạn, hoặc còn dưới 10 phút khi tạo hold mới |
| `FORBIDDEN` | 403 | Sai vai trò |
| `NOT_FOUND` | 404 | Không tồn tại, hoặc sai rạp (`scopeToCinema`) |
| `INVALID_IDEMPOTENCY_KEY` | 400 | Thiếu hoặc sai định dạng `Idempotency-Key` |
| `IDEMPOTENCY_KEY_REUSED` | 422 | Cùng key nhưng khác nội dung request |
| `REQUEST_IN_PROGRESS` | 409 | Cùng key đang được xử lý |
| `INTERNAL_SERVER_ERROR` | 500 | Lỗi hệ thống |

Mã nghiệp vụ của từng module (`SEAT_TAKEN`, `HOLD_EXPIRED`, `PRICE_CHANGED`...) do chủ module sở hữu. Mã `RATE_LIMITED` thay `TOO_MANY_REQUESTS` ở limiter toàn cục.

## 2. Guest session

**`POST /api/v1/guest-sessions`**: cấp token cho khách chưa đăng nhập, dùng trước khi giữ ghế.

- Không cần xác thực, không có body, rate limit theo IP (mặc định 10 lần mỗi phút, cấu hình được bằng biến môi trường; mức mặc định là đề xuất của Trâm Anh).
- **201 Created**, header `Cache-Control: no-store`:

```json
{
  "data": {
    "guestToken": "mG3x...base64url",
    "expiresAt": "2026-12-17T12:30:00Z"
  }
}
```

- Lỗi: 429 `RATE_LIMITED`.
- Token ngẫu nhiên đủ dài, hạn **30 phút**; backend chỉ lưu hash SHA-256 (cùng hàm `hashToken` của `token.service.js`) và hạn; không lưu hoặc ghi log token gốc.
- Frontend gửi token qua header `X-Guest-Token`, giữ trong bộ nhớ, không dùng `localStorage`. Tải lại trang (F5) thì mất token: xin token mới và chọn lại ghế; hold cũ tự hết hạn, không gia hạn.

## 3. Xác định chủ sở hữu và chuỗi middleware

### 3.1 Quy tắc

- Customer dùng `Authorization: Bearer <accessToken>`; Guest dùng `X-Guest-Token`. Có cả hai thì **JWT được ưu tiên**. JWT không hợp lệ trả 401, **không hạ thành Guest**.
- Các route giữ ghế và Booking chỉ cho Customer và Guest; staff, manager, admin nhận 403 `FORBIDDEN`.
- Guest token hết hạn thì không xác định được chủ nên không replay được: 401 `GUEST_TOKEN_EXPIRED`.

### 3.2 Middleware Trâm Anh cung cấp

| Middleware | Dùng cho | Hành vi |
| :-- | :-- | :-- |
| `authenticateOrGuest` | Giữ ghế, nhả ghế, `GET /seat-holds/active`, Booking | Gắn `req.owner` là `{ type: "customer", userId }` hoặc `{ type: "guest", tokenHash }` |
| `requireJwtAndGuestToken` | `PUT /seat-holds/:id/owner` | Bắt buộc cả hai token hợp lệ; gắn đồng thời `req.user` và `req.guest` |
| `guestTokenMinRemaining(10 phút)` | Chỉ `POST /seat-holds` | Guest còn dưới 10 phút: 401 `GUEST_TOKEN_EXPIRED`; không áp dụng cho Customer, nhả ghế, Booking |
| `idempotency({ operation })` | Giữ ghế, Booking | Xem mục 4 |

`PUT /seat-holds/:id/owner` do Anh Thư viết endpoint; Trâm Anh chỉ cung cấp middleware.

### 3.3 Thứ tự chuỗi middleware

- `POST /api/v1/seat-holds`: rate limit, `authenticateOrGuest`, `validateBody`, `idempotency`, `guestTokenMinRemaining`, handler.
- `POST /api/v1/bookings`: rate limit, `authenticateOrGuest`, `validateBody`, `idempotency`, handler.
- `validateBody` đứng trước `idempotency` để request sai schema không chiếm key. Bước kiểm 10 phút đứng sau `idempotency` để replay không bị chặn.

## 4. Middleware idempotency

**Header:** `Idempotency-Key: <UUID>`. Áp dụng cho giữ ghế, tạo booking, tạo phiên thanh toán (Payment tự triển khai theo cùng quy tắc). Mỗi thao tác mới của khách dùng một key mới; retry cùng thao tác dùng lại key cũ.

**Khóa:** chủ sở hữu + thao tác API + key. Key lưu **24 giờ**, độc lập với hạn hold (10 phút) và hạn Guest token (30 phút). Retry không gia hạn hay khôi phục hold đã hết hạn.

### 4.1 Hành vi

| Tình huống | Kết quả |
| :-- | :-- |
| Thiếu hoặc sai định dạng key ở route bắt buộc | 400 `INVALID_IDEMPOTENCY_KEY` (không lưu) |
| Lần đầu | Ghi bản ghi `processing` rồi chạy handler |
| Cùng key, cùng nội dung, đã có kết quả | Phát lại đúng status và body đã lưu, không chạy handler |
| Cùng key, khác nội dung | 422 `IDEMPOTENCY_KEY_REUSED` (không lưu, không ghi đè key gốc) |
| Cùng key đang xử lý, khóa còn hạn | 409 `REQUEST_IN_PROGRESS` (không lưu, không ghi đè key gốc) |
| Khóa hết hạn (60 giây), chưa có kết quả | Request mới tiếp quản khóa, đổi mã khóa và chạy lại handler |
| Handler trả 2xx, 409 hoặc 422 | Lưu status và body |
| Handler trả 5xx, hoặc 401, 429 | Không lưu; xóa bản ghi `processing` để retry chạy lại |

Lỗi 409 và 422 nghiệp vụ do handler trả được lưu và phát lại cho cùng key; vì vậy frontend phải dùng key mới cho mỗi thao tác mới (ví dụ chọn lại ghế sau khi nhả hold cũ).

### 4.2 Ghi kết quả trong transaction

Handler tự quản lý transaction và gọi trong transaction trước khi commit:

```js
await req.idempotency.record(trx, { status: 201, body: { data: { /* response hợp lệ */ } } });
```

- Kết quả được commit cùng lúc với hold hoặc booking. Nếu server chết sau commit, retry sau khi khóa hết hạn thấy kết quả và phát lại đúng response cũ, không tạo hold mới.
- Mỗi lần chạy handler có một mã khóa riêng. `record` và bước lưu cuối của middleware kiểm mã khóa còn khớp; nếu request cũ đã bị tiếp quản thì lỗi, transaction bị hủy trước khi commit, không ghi đè kết quả của request mới.
- **Booking:** gọi `record` trong transaction với response hợp lệ tại thời điểm đó (201, `bookingId`, `bookingCode`, `paymentUrl: null`, `paymentExpiresAt: null`). Sau khi gọi Payment xong, middleware ghi đè bằng response cuối. Nếu server chết giữa chừng, retry nhận bản `paymentUrl: null` và Checkout lấy link bằng `POST /bookings/:id/payment-sessions`.
- Các ràng buộc `UNIQUE` của Hiếu và Thư (`bookings.hold_id`, hold active mỗi chủ) vẫn giữ làm lưới an toàn.

### 4.3 Bảng lưu key

`idempotency_keys` do Trâm Anh sở hữu: khóa chủ sở hữu (`customer:<userId>` hoặc `guest:<tokenHash>`), thao tác, key, hash nội dung request, trạng thái, hạn khóa, mã khóa lần chạy, status và body đã lưu, hạn 24 giờ; duy nhất theo (chủ, thao tác, key). Không cần cột bổ sung trong migration hold hoặc booking.

## 5. Webhook thanh toán (Trâm Anh nhận, Payment gửi)

**`POST /api/v1/webhooks/payment`**

### 5.1 Nhận và xác thực

- Route mount `express.raw` **trước** `express.json`, parser chung bỏ qua route này; ký trên body thô, không parse rồi serialize lại. Route được miễn limiter toàn cục theo IP và dựa vào chữ ký.
- Header: `X-Event-Id`, `X-Timestamp` (mili giây), `X-Signature` (HMAC-SHA256 dạng hex thuần, không tiền tố).
- Chữ ký (đúng `payment/src/utils/hmac.js`), khóa là `PAYMENT_WEBHOOK_SECRET`:

```
signature = HMAC_SHA256(secret, `${timestamp}.${eventId}.${rawBody}`)  // hex
```

- So sánh bằng `timingSafeEqual`; lệch thời gian tối đa 5 phút.

**Body:**

```json
{
  "eventId": "evt_01...",
  "type": "payment.succeeded",
  "sessionId": "ps_...",
  "bookingRef": "0fc36fee-1956-4a16-b33d-f6fc0a150eb5",
  "amount": 280000,
  "occurredAt": "2026-12-17T12:05:00Z"
}
```

`type` là một trong `payment.succeeded`, `payment.failed`, `payment.expired`. `bookingRef` chính là `bookingId` (UUID); `bookingCode` chỉ để hiển thị. `eventId` trong body phải trùng `X-Event-Id`.

### 5.2 Phản hồi (object trực tiếp)

| HTTP | Khi nào |
| :-- | :-- |
| 200 `{ "received": true, "duplicate": false }` | Đã xử lý |
| 200 `{ "received": true, "duplicate": true }` | `eventId` đã xử lý trước đó |
| 401 | Sai chữ ký, lệch quá 5 phút, thiếu header |
| 422 | Sai schema, `eventId` body khác `X-Event-Id`, `amount` khác tổng tiền đơn, `sessionId` không khớp đơn |
| 404 | Không có booking |
| 5xx | Lỗi hệ thống thật (Payment sẽ retry) |

### 5.3 Xử lý

Trong **một transaction**: ghi `processed_webhook_events` (khóa chính `event_id`), gọi hàm cập nhật trạng thái dùng chung của Hiếu (`applyBookingTransition`), commit. Webhook và các luồng khác không `UPDATE bookings` trực tiếp.

| Sự kiện | Kết quả trên booking |
| :-- | :-- |
| `payment.succeeded` | `pending_payment` thành `confirmed`; ghế chuyển thành ghế đã bán; gửi email vé sau commit |
| `payment.failed` | Giữ `pending_payment`; đánh dấu `payment_session_status = 'failed'` và xóa `payment_url` / `payment_expires_at` để khách tạo phiên mới nếu còn hạn |
| `payment.expired` | Giữ `pending_payment` (không nhả ghế sớm); đánh dấu `payment_session_status = 'expired'` và xóa `payment_url` / `payment_expires_at` để khách tạo phiên mới nếu đơn còn hạn; việc chuyển booking sang `expired` và nhả ghế do job hết hạn booking xử lý sau grace period |
| Booking đã `expired` hoặc `cancelled` (sự kiện đến muộn) | Không khôi phục; ghi log `LATE_PAYMENT` kèm `sessionId`, `bookingId`, `amount`, `eventId` để hoàn tiền thủ công; trả 200 để Payment ngừng retry |

Email gửi **sau khi commit**; lỗi gửi chỉ ghi log, không rollback đơn đã `confirmed` và không làm webhook trả 5xx.

### 5.4 Chính sách retry (phía Payment gửi)

Tối đa 5 lần retry sau lần gửi đầu (tối đa 6 lần), khoảng cách 1 giây, 5 giây, 30 giây, 2 phút, 10 phút; timeout 5 giây mỗi lần. Chỉ retry lỗi mạng, 429 và 5xx; không retry 401, 404, 422. Giữ nguyên `eventId` và body, tạo `timestamp` và chữ ký mới mỗi lần.

## 6. Notification client (Trâm Anh gọi, Nguyên nhận)

### 6.1 Cuộc gọi

**`POST {NOTIFICATION_SERVICE_URL}/api/v1/notifications/send`**

- `Authorization: Bearer <service token EdDSA>`: token hiệu lực tối đa 60 giây (cơ chế đã có trong `notification.client.js`); chuyển tiếp `x-request-id`.
- Body: `{ "template": "...", "to": "...", "data": { ... } }`.
- Phản hồi thành công: `202 { "accepted": true, "emailLogId": "..." }`.
- Lỗi: 401, 403, 422 `VALIDATION_ERROR`, 409 `REQUEST_IN_PROGRESS`, 502 `EMAIL_SEND_FAILED`, 503. Kết quả SMTP không rõ trả 502 `EMAIL_DELIVERY_UNCERTAIN`; retry cùng key trả 409 cùng mã, cần [đối chiếu SMTP](SOA-IDEMPOTENCY-RECOVERY.md) trước khi gửi lại.

### 6.2 Phía Core gọi

- Gửi **sau khi** đã commit trạng thái booking.
- Timeout 5 giây; retry tối đa 3 lần (1 giây, 5 giây, 30 giây), chỉ khi lỗi mạng, 429 hoặc 5xx.
- Gửi thất bại chỉ ghi log, không làm hỏng đơn đã `confirmed`.
- Hàm gọi: `sendTicketIssued({ bookingId, to, data })` và `sendBookingCancelled({ bookingId, to, data })`; Hiếu gọi `sendBookingCancelled` sau commit khi hủy vé. `to` là email của Guest hoặc email tài khoản.

### 6.3 Template và `data`

| Template | Trường `data` |
| :-- | :-- |
| `verify-email` (đã có) | `fullName`, `verifyUrl` |
| `ticket-issued` | `fullName`, `bookingCode`, `movieTitle`, `cinemaName`, `screenName`, `startsAt`, `seats[]`, `combos[{ name, quantity }]`, `totalAmount`, `qrPayload` |
| `booking-cancelled` | `fullName`, `bookingCode`, `movieTitle`, `startsAt`, `seats[]`, `cancelledAt`, `refundNote` (tùy chọn) |

- `qrPayload` bằng `bookingCode`; màn Soát vé đọc đúng chuỗi này.
- `startsAt` là ISO 8601 UTC; template tự định dạng sang giờ Việt Nam. Nguyên escape toàn bộ `data` khi render email.

## 7. Giới hạn JSON và parser

- Mặc định mọi route: JSON tối đa **100 KB** (`defaultJsonBody()` thay `express.json` toàn cục).
- Ngoại lệ có khai báo trong `middlewares/jsonBody.js`: **`PUT /api/v1/movies/:id/poster`** nhận tối đa **512 KB** (ảnh nén 350 KB sau Base64 vẫn lọt). Route phải gắn theo thứ tự: `authenticate`, `authorize` (admin), rate limit, `jsonBody('512kb')`, `validate`. Parser riêng đứng **sau** xác thực để người chưa đăng nhập không đẩy được body lớn.
- `DELETE /api/v1/movies/:id/poster` không có body.
- Route webhook thanh toán dùng `express.raw` (mục 5), cũng được parser chung bỏ qua.
- Vượt giới hạn: 413 `PAYLOAD_TOO_LARGE`.

## 8. Response Auth hiện có (giữ riêng, object trực tiếp)

Theo code trên `main`; các route nằm dưới `/api/v1/auth`.

| Route | Response thành công |
| :-- | :-- |
| Đăng ký | `{ message, user }` |
| Đăng nhập | `{ accessToken, user }` (đặt thêm cookie refresh token) |
| Làm mới token | `{ accessToken, user }` |
| Thông tin tài khoản (`me`) | `{ user }` |
| Các route còn lại (xác thực email, đăng xuất...) | `{ message }` |

- Access token là JWT, hạn mặc định 15 phút; refresh token là cookie `httpOnly`, `SameSite=Strict`, phạm vi `/api/v1/auth`.
- Lỗi dùng chung định dạng ở mục 1; mã thường gặp: `UNAUTHORIZED`, `INVALID_TOKEN`, `FORBIDDEN`, `RATE_LIMITED`.
- `apiClient` (frontend): gắn `X-Guest-Token` khi chưa đăng nhập; không gọi refresh khi gặp `GUEST_TOKEN_*`; giữ nguyên `Idempotency-Key` khi retry sau làm mới token.

## 9. Trạng thái các điểm phối hợp khi tích hợp

| Điểm | Phối hợp với | Trạng thái |
| :-- | :-- | :-- |
| `currency: "VND"` trong body webhook | Nguyên | Đã xác nhận; schema và controller kiểm tra `currency: "VND"`. |
| `Idempotency-Key` cho notification | Nguyên | Đã thống nhất UUID v5 từ `${bookingId}:${template}` với namespace cố định `d94b7d20-5e1c-4a47-9c9f-7b2b5f8e1a01`. |
| Phản hồi `202 { accepted, emailLogId }` | Nguyên | Đã thống nhất. |
| Template `reset-password` | Nguyên | Đã có ở `notification.client.js` và nhánh Notification Tuần 2 (`services/notification`). |
| `markBookingPaymentSessionFailed` / xử lý `payment.failed` & `payment.expired` | Hiếu, Thư, Nguyên | Webhook gọi `markPaymentSessionFailed` (`payment.failed`) và `markPaymentSessionExpired` (`payment.expired`) trong cùng transaction khi đơn ở `pending_payment`, giữ nguyên trạng thái đơn để luồng hết hạn booking xử lý riêng sau grace period. |
| Tên trường giờ chiếu `startsAt` và bộ `data` của `booking-cancelled` | Hiếu | Đã thống nhất dùng `startsAt` (ISO 8601 UTC). |
| Cách gọi `req.idempotency.record` trong Booking | Hiếu | Đã xác nhận cho giữ ghế và Booking. |
| Rate limit mặc định của `POST /guest-sessions` (10 lần mỗi phút mỗi IP) | Cả nhóm | Đã áp dụng mặc định cấu hình qua env. |
| Hành vi `authenticate`, `authorize`, `scopeToCinema` cho Soát vé (404 khi sai rạp; `cinemaIds` nằm trong JWT nên đổi gán rạp có hiệu lực sau tối đa 15 phút) | Nguyên | Đã áp dụng theo code hiện có. |
| Thời hạn đệm job hết hạn so với retry webhook (khoảng 13 phút) | Hiếu | Hiếu chọn 60 giây đệm, cấu hình được. |
| Merge thay đổi `validateBody` 422 và `fieldErrors` khóa phẳng | Cả nhóm | Đã merge qua PR #44. |
