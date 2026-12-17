# Hợp đồng API giữ ghế và Checkout · V22 · 15/12/2026

Bản làm việc chung cho Hold, SeatMap và Checkout. V22 bổ sung xác nhận E1–E3 của Nhi vào V21, giữ nguyên quy ước retry, xác thực và giới hạn tần suất của Trâm Anh. Các mẫu JSON dùng để đối chiếu khi tích hợp.

Tài liệu mô tả cách SeatMap và Checkout phối hợp với các API giữ ghế, suất chiếu và Booking. Bảng A–F phân biệt các quy ước đã thống nhất với những điểm cần kiểm tra khi tích hợp.

| Mã                 | Nội dung                                                                                                                            | Trạng thái nghiệp vụ         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| A · Đổi lựa chọn   | TA và Hiếu đồng ý 409 ACTIVE_HOLD_EXISTS, giữ lượt cũ đến khi khách đồng ý nhả.                                                     | Đã thống nhất.               |
| B · Chuyển chủ     | TA xác thực cả hai token, Thư chuyển chủ. Hiếu đọc user_id mới bằng JWT. Nếu Customer đã có hold khác, giữ cả hai và trả 409.       | Đã thống nhất nghiệp vụ.     |
| C · Hold → Booking | Hiếu nhận migration và Booking, xác nhận thứ tự khóa, hết hạn, active và retry ở mục 4.                                             | Đã thống nhất.               |
| D · Thanh toán     | Nguyên xác nhận dùng link từ Booking và lấy lại qua Core. Hiếu cung cấp payment-sessions, gửi returnUrl đầy đủ và phụ trách Lookup. | Đã thống nhất phần Checkout. |
| E · Ghế và giá     | Nhi xác nhận dữ liệu ghế và bảng giá. Hiếu phụ trách tính và lưu giá chính thức tại Booking.                                        | Đã thống nhất E1–E3.         |
| F · Chi tiết suất  | Hiếu nhận GET chi tiết suất kèm pricing và đổi dữ liệu lịch, ghế sang camelCase.                                                    | Đã thống nhất.               |

**Theo dõi khi tích hợp** · Đối chiếu migration và API suất của Hiếu, middleware và cấu hình giới hạn của TA khi có code. Hiếu và Nguyên phối hợp phần Payment.

**Quy ước chung** · JSON camelCase, ID dạng UUID, giờ UTC ISO 8601 có thể có mili giây. FE đọc bằng Date. Tiền nguyên VNĐ. Lỗi theo `{ error: { code, message, details?, requestId } }`. Lỗi theo trường dùng `details.fieldErrors` với đường dẫn phẳng như `guest.email` và `combos.0.quantity`. Lỗi ở gốc dùng `details.formErrors`. JSON sai cú pháp hoặc sai params/query trả 400, body sai schema trả 422. TA đề xuất chỉ Customer và Guest được giữ ghế, các vai trò khác trả 403 FORBIDDEN. Hiếu áp dụng cùng quyền cho Booking.

**Xác thực đã thống nhất · TA → Thư và Hiếu** · Customer gửi `Authorization: Bearer <accessToken>`. Guest nhận token từ `POST /api/v1/guest-sessions` và gửi `X-Guest-Token: <guestToken>`. JWT được ưu tiên, JWT sai trả 401. Riêng mục 3 bắt buộc cả hai token. Guest token chỉ giữ trong bộ nhớ, server lưu hash và không ghi log token gốc.

- Guest token có hạn 30 phút. Chỉ tạo lượt mới nếu token còn ít nhất 10 phút. Nếu không đủ, trả 401 GUEST_TOKEN_EXPIRED. Không áp dụng điều kiện còn 10 phút cho nhả ghế hay Booking.
- Mỗi chủ có tối đa một lượt còn hiệu lực, 1–8 seat ID khác nhau trong cùng suất, giữ 10 phút. Mất phiên Guest khi tải lại trang thì chọn lại, lượt cũ tự hết hạn.
- POST giữ ghế và POST Booking dùng hai `Idempotency-Key` dạng UUID riêng. Retry cùng chủ, thao tác, key và body trả lại status và body cũ trong 24 giờ. Retry không gia hạn hay khôi phục hold. Thiếu key trả 400, đang xử lý 409, cùng key khác body 422.

- TA phụ trách xác thực, idempotency, errorHandler, CORS và apiClient. CORS cho phép gửi X-Guest-Token, Idempotency-Key và đọc Location, Retry-After. Không refresh JWT khi gặp `GUEST_TOKEN_*`.

## Xử lý retry cho POST Hold và Booking

1. Middleware của TA quản lý `idempotency_keys`. Khóa phân theo chủ (userId hoặc guestTokenHash), thao tác và UUID, kèm hash nội dung request. Guest dùng cùng `hashToken` (SHA-256 hex) như guest_sessions. Không thêm cột key vào Hold hay Booking.
2. Middleware ghi trạng thái `processing` và cấp mã riêng cho mỗi lần chạy. Khóa xử lý có hạn 60 giây. Nếu hết hạn mà chưa có kết quả, lần thử lại có thể tiếp quản bằng mã mới. Khi ghi kết quả phải kiểm tra mã. Lượt cũ mất quyền ghi phải rollback nếu còn trong transaction và không được ghi đè kết quả mới.
3. Handler tự quản lý transaction. Trước khi commit thao tác thành công, gọi `await req.idempotency.record(trx, { status, body })` trong chính transaction đó. Nếu ghi thất bại thì rollback. Sau sự cố, khi đã có kết quả được commit, phát lại kết quả ấy kể cả khi hold đã nhả, hết hạn hoặc đã chuyển sang Booking. FE không dùng kết quả cũ làm bằng chứng hold còn hiệu lực.
4. Lưu 2xx và 409/422 nghiệp vụ do handler trả. Không lưu lỗi key của middleware (`REQUEST_IN_PROGRESS`, `IDEMPOTENCY_KEY_REUSED`, `INVALID_IDEMPOTENCY_KEY`), 401, 429 hay 5xx. Không ghi đè kết quả đã commit bằng lỗi. Sau 409 nghiệp vụ, nếu khách thực hiện thao tác mới thì dùng key mới.

**Thứ tự POST giữ ghế** · Rate limit → authenticateOrGuest → validateBody → idempotency → kiểm tra Guest còn ít nhất 10 phút khi tạo mới → handler. Body sai schema bị từ chối trước khi chiếm key. Guest còn hạn nhưng dưới 10 phút vẫn được replay. Token đã hết hạn trả 401 GUEST_TOKEN_EXPIRED trước khi tra key. Khi tích hợp, áp dụng giới hạn IP trước xác thực và giới hạn theo chủ khi đã xác định danh tính.

## 1. POST /api/v1/seat-holds · Tạo lượt giữ ghế

**Anh Thư (API Hold) → SeatMap và Checkout của Thư.** Checkout chuyển holdId cho Booking của Hiếu. Gửi header xác thực ở trên, `Content-Type: application/json` và `Idempotency-Key`.

**Request**

```json
{
  "showtimeId": "b1254d8e-4433-45f8-aaa8-d52a91ff1001",
  "seatIds": [
    "e085c962-424a-41a8-8ee8-3d984f17c101",
    "e085c962-424a-41a8-8ee8-3d984f17c102"
  ]
}
```

**201 Created** · Thành công khi giữ được toàn bộ ghế.

```http
Location: /api/v1/seat-holds/40d623da-a9bc-4780-ac52-292a1e76c003
Cache-Control: no-store
```

```json
{
  "data": {
    "holdId": "40d623da-a9bc-4780-ac52-292a1e76c003",
    "showtimeId": "b1254d8e-4433-45f8-aaa8-d52a91ff1001",
    "seatIds": [
      "e085c962-424a-41a8-8ee8-3d984f17c101",
      "e085c962-424a-41a8-8ee8-3d984f17c102"
    ],
    "expiresAt": "2026-12-17T12:10:00.000Z"
  }
}
```

**Điều kiện** · Suất đang on_sale và chưa bắt đầu. Ghế phải thuộc đúng phòng, đang hoạt động, còn trống và không tạo ghế lẻ. Backend kiểm tra lại toàn bộ. Một ghế không hợp lệ thì không giữ ghế nào. Không nhận giá hoặc userId từ client.

| HTTP      | Mã lỗi dự kiến                                                                                             |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| 400       | MALFORMED_JSON, INVALID_IDEMPOTENCY_KEY                                                                    |
| 401 / 403 | UNAUTHORIZED, INVALID_TOKEN, GUEST_TOKEN_INVALID, GUEST_TOKEN_EXPIRED / FORBIDDEN                          |
| 404       | SHOWTIME_NOT_FOUND, SEAT_NOT_FOUND                                                                         |
| 409       | SHOWTIME_NOT_ON_SALE, SEAT_TAKEN, ACTIVE_HOLD_EXISTS, REQUEST_IN_PROGRESS                                  |
| 422       | VALIDATION_ERROR, SEAT_LIMIT_EXCEEDED, INVALID_SEAT_SELECTION, LONE_SEAT_VIOLATION, IDEMPOTENCY_KEY_REUSED |
| 429 / 500 | RATE_LIMITED / INTERNAL_SERVER_ERROR                                                                       |

**Giới hạn đã thống nhất** · POST 10 lần/phút, DELETE 20 lần/phút, tính riêng theo IP và chủ sở hữu. Cấu hình bằng biến môi trường. Vượt ngưỡng trả 429 RATE_LIMITED kèm Retry-After. GET active và polling ghế dùng giới hạn đọc riêng, không dùng chung trần 120 lần/phút. Chưa có con số riêng cho các route đọc.

## 2. DELETE /api/v1/seat-holds/:id · Nhả toàn bộ lượt

**Anh Thư (API Hold) → SeatMap và Checkout của Thư.** `:id` là holdId dạng UUID. Gửi header xác thực, không có body, không cần Idempotency-Key.

**204 No Content** khi đúng chủ và nhả thành công, kể cả hold hết hạn còn bản ghi. Hold hết hạn nếu status = expired hoặc status = active và expires_at ≤ now(). Không nhả ghế đã chuyển sang Booking.

**Lỗi** · 400 VALIDATION_ERROR nếu sai UUID. 404 HOLD_NOT_FOUND nếu không tồn tại, sai chủ, đã nhả hoặc đã chuyển sang Booking. Các lỗi 401, 403, 429 và 500 như mục 1.

### A · Khi khách đổi ghế hoặc đổi suất

TA và Hiếu đồng ý POST mới với key mới trả **409** nếu khách còn hold. Chỉ trả thông tin của chính người gọi.

```json
{
  "error": {
    "code": "ACTIVE_HOLD_EXISTS",
    "message": "Bạn đang giữ ghế. Bạn có muốn nhả ghế cũ để chọn lại không?",
    "details": {
      "holdId": "40d623da-a9bc-4780-ac52-292a1e76c003",
      "expiresAt": "2026-12-17T12:10:00.000Z"
    },
    "requestId": "req-hold-001"
  }
}
```

Nếu đồng ý, Checkout gọi DELETE, tải lại ghế rồi POST với key mới. Khách có thể mất ghế cũ sau khi nhả. Nếu khách hủy thao tác thì giữ nguyên hold cũ.

## 3. B · Guest đăng nhập giữa Checkout

**Thư → Checkout, TA xác thực cả hai token.** `PUT /api/v1/seat-holds/:id/owner`. Checkout gửi cả JWT hợp lệ và X-Guest-Token của lượt đang giữ, không có body. Chỉ thao tác này mới được đổi chủ.

- Lần đầu, backend xác thực cả hai token, kiểm tra hold còn hạn và thuộc đúng Guest rồi chuyển sang userId trong một transaction. Giữ nguyên holdId, ghế và expiresAt. Trả **200** với data như mục 1. Nếu mất phản hồi, gửi lại PUT với cả hai token còn hợp lệ. Khi hold còn hạn và đã thuộc đúng Customer trong JWT, trả 200 với hold hiện tại, không chuyển lại hay gia hạn. Nếu Guest token không còn hợp lệ, Checkout dùng JWT gọi GET ở mục 6 và đối chiếu holdId để kiểm tra kết quả.
- Nếu Customer có lượt khác, trả **409 ACTIVE_HOLD_EXISTS** và giữ cả hai. Checkout dùng JWT gọi GET ở mục 6 để lấy đúng lượt Customer. Khách có thể dùng lượt đó hoặc nhả nó rồi thử chuyển lượt Guest còn hạn.
- Sai ID trả 400. Thiếu hoặc sai token trả 401. Sai chủ hoặc không còn hold trả 404 HOLD_NOT_FOUND. Hold đúng chủ nhưng đã hết hạn và còn bản ghi trả 409 HOLD_EXPIRED.

## 4. C và D · POST /api/v1/bookings

**Hiếu (API Booking) → Checkout của Thư.** Theo phản hồi của Hiếu. Với JWT Customer hợp lệ, bỏ qua guest. Guest bắt buộc có thông tin liên hệ. Gửi xác thực như mục 1, JSON và Idempotency-Key mới dành cho Booking.

Mã đặt chỗ do Booking sinh gồm 10 ký tự ngẫu nhiên, loại 0, O, 1, I. Mã tra cứu vẫn theo schema `^[A-Z0-9]{8,16}$`.

**Guest có combo** · Bắt buộc họ tên, email và số điện thoại Việt Nam hợp lệ. Nếu lỗi, trả 422 với details.fieldErrors theo tên trường, ví dụ `guest.email`.

```json
{
  "holdId": "40d623da-a9bc-4780-ac52-292a1e76c003",
  "guest": {"fullName":"Nguyễn An","email":"an@example.com","phone":"0901234567"},
  "combos": [{"comboId":"e607e48d-01cd-4e96-85f7-3f01ac4512c7","quantity":2}],
  "expectedTotalAmount": 280000
}
```

**Customer không chọn combo** · Lấy thông tin từ tài khoản. Đây là kịch bản độc lập với ví dụ Guest.

```json
{
  "holdId": "40d623da-a9bc-4780-ac52-292a1e76c003",
  "combos": [],
  "expectedTotalAmount": 150000
}
```

- Hiếu đọc suất và ghế từ holdId, kiểm tra đúng chủ, còn hạn và suất còn on_sale với starts_at > now() như khi tạo hold. Checkout không gửi lại seatIds. Tạo Booking, chuyển toàn bộ ghế sang đơn và tiêu thụ hold trong cùng một transaction. Nếu lỗi trước khi commit, rollback và giữ nguyên hạn cũ của hold.
- Mỗi comboId xuất hiện một lần, quantity nguyên 1–20 mỗi loại, không chọn thì gửi mảng rỗng. Backend tính giá từ DB. expectedTotalAmount chỉ dùng để so sánh với giá khách vừa xem.
- Nếu giá đổi, trả 409 PRICE_CHANGED kèm details gồm seatSubtotal, comboSubtotal và totalAmount. Combo ngừng bán trả 409 COMBO_UNAVAILABLE kèm comboIds. Chưa tạo đơn, khách xác nhận lại bằng key mới nếu hold còn hiệu lực.
- Trả 404 HOLD_NOT_FOUND nếu sai chủ, đã dọn hoặc đã dùng. 409 HOLD_EXPIRED nếu còn bản ghi đúng chủ đã hết hạn. 409 SHOWTIME_NOT_ON_SALE nếu ngừng bán hoặc đã bắt đầu. Retry sau mất mạng phải kiểm tra kết quả theo key trước khi báo hold đã dùng.

**201 Created** · Ví dụ Guest, Location trỏ tới `/api/v1/bookings/<bookingId>`. Trả Cache-Control: no-store. Lỗi xác thực, JSON, key và giới hạn như mục 1.

```json
{
  "data": {
    "bookingId":"0fc36fee-1956-4a16-b33d-f6fc0a150eb5",
    "bookingCode":"K7M4Q9XT2P",
    "status":"pending_payment",
    "seatSubtotal":150000,
    "comboSubtotal":130000,
    "totalAmount":280000,
    "paymentUrl":"https://payment.example.com/pay/demo-session",
    "paymentExpiresAt":"2026-12-17T12:14:00.000Z"
  }
}
```

### C · Dữ liệu và giao dịch

- Theo Hiếu, mỗi dòng `seat_holds` có id, showtime_id, đúng một trong user_id và guest_token_hash (hashToken của TA, SHA-256 hex), status, expires_at, booking_id và created_at. Trạng thái gồm active, released, consumed, expired. UNIQUE riêng theo từng loại chủ khi active, kể cả khác suất. Bảng `seat_hold_items` có hold_id, showtime_id, seat_id và UNIQUE(showtime_id, seat_id). Bảo đảm item cùng suất với hold.
- Trong cùng giao dịch trước khi thêm, xử lý hold quá hạn của chủ và các hold hết hạn đang chặn ghế đã chọn. Khi nhả, hết hạn hoặc tiêu thụ, bỏ các item của lượt đó và giữ dòng hold với trạng thái tương ứng. Không để UNIQUE chặn ghế hết hạn. Chuyển chủ đặt user_id và guest_token_hash = NULL. Sau đó Booking chỉ nhận JWT khớp user_id của hold này. Khi Booking thành công, ghi booking_id.
- **Thứ tự khóa đã thống nhất.** Khi có holdId, đọc showtime_id bất biến để xác định suất. Khóa suất bằng SELECT ... FOR UPDATE, nếu có nhiều suất thì khóa theo id tăng dần. Sau đó khóa hold, kiểm tra lại chủ, trạng thái và hạn. Áp dụng cho giữ, nhả, chuyển chủ, Booking và dọn hết hạn. Không gọi Payment trong lúc giữ khóa DB.
- **Ghế đã đặt.** Hold, API ghế và Booking cùng kiểm tra booking_seats.active. Hiếu dùng UNIQUE (showtime_id, seat_id) WHERE active. Khi đơn chuyển sang cancelled hoặc expired, applyBookingTransition đặt active = false trong cùng transaction, giữ dòng và seat_price. Theo kế hoạch của Hiếu, job quét mỗi 30 giây, chuyển pending_payment sang expired sau khoảng đệm cấu hình qua biến môi trường (mặc định 60 giây sau expires_at). Với cấu hình mặc định, ghế có thể còn bị chiếm khoảng 60–90 giây sau hạn nếu job chạy đúng lịch. Không suy ra ghế trống từ giờ hết hạn Booking. Hold vẫn hết hiệu lực theo mục 2.
- **Retry Booking.** Sau xác thực, kiểm tra kết quả đã lưu trước khi xét hold. Cùng chủ, thao tác, key và body trong 24 giờ trả lại status và body đã lưu, kể cả paymentUrl null. Cùng key khác body trả 422 IDEMPOTENCY_KEY_REUSED, đang xử lý trả 409 REQUEST_IN_PROGRESS. Key mới trên hold đã consumed trả 404 HOLD_NOT_FOUND. UNIQUE trên bookings.hold_id chỉ chống tạo đơn trùng. Hiếu gọi `record` trong transaction tạo Booking với 201, bookingId, bookingCode và hai trường paymentUrl, paymentExpiresAt bằng null. Sau commit, Core gọi Payment rồi middleware cập nhật response cuối. Nếu có sự cố trước khi cập nhật, replay có thể trả bản null. Checkout tiếp tục theo mục D.

### D · Tiếp tục thanh toán trên đơn đã tạo

TA đề nghị Hiếu và Nguyên chốt cách thay phiên failed hoặc expired khi đơn vẫn còn hạn. Checkout chỉ gọi Core, không tự tạo phiên trực tiếp. Bảng dưới đây mô tả phương án tích hợp dự kiến.

Nếu đã commit nhưng chưa tạo được phiên, Hiếu trả **201**, giữ đơn và để cả paymentUrl và paymentExpiresAt là null. Không khôi phục hold. Checkout dùng link và hạn khi có, nếu thiếu link thì gọi Core cho đúng đơn. Không gọi trực tiếp Payment bằng x-api-key từ trình duyệt.

**Hiếu cung cấp theo hợp đồng** `POST /api/v1/bookings/:id/payment-sessions` với :id là bookingId. Customer dùng JWT chủ đơn. Guest gửi `{"contact":"an@example.com"}` với email hoặc số điện thoại đã nhập, độc lập với Guest token. Endpoint tự chống tạo trùng, không cần Idempotency-Key từ Checkout.

| Kết quả                                                    | Phản hồi                |
| ---------------------------------------------------------- | ----------------------- |
| Đơn pending_payment còn hạn, phiên đang pending và còn hạn | 200, trả phiên đó       |
| Đơn pending_payment còn hạn, cần phiên mới                 | 201, trả phiên vừa tạo  |
| Đơn hết hạn                                                | 409 BOOKING_EXPIRED     |
| Đơn không còn chờ thanh toán                               | 409 BOOKING_NOT_PAYABLE |

```json
{"data":{"bookingId":"0fc36fee-1956-4a16-b33d-f6fc0a150eb5","paymentUrl":"https://payment.example.com/pay/demo-session","paymentExpiresAt":"2026-12-17T12:14:00.000Z"}}
```

Hiếu gửi Payment bookingRef = bookingId (UUID) và returnUrl đầy đủ `<CLIENT_ORIGIN>/lookup?bookingCode=<bookingCode>` khi tạo phiên. Không đưa contact vào URL. Nguyên đã ghi nhận lưu ý về fallback. Khi tích hợp, Hiếu và Nguyên kiểm tra trường hợp thiếu hoặc sai returnUrl để tránh dùng bookingRef thay bookingCode.

Lookup dùng Cache-Control: no-store và giới hạn riêng theo IP và bookingCode. Hiếu xác nhận phụ trách FE Tra cứu và Hủy vé. Lookup đọc bookingCode từ query, nhận contact từ Guest hoặc JWT của Customer và gọi `POST /api/v1/bookings/lookup`. Sai mã hoặc sai contact đều trả 404 BOOKING_NOT_FOUND. Lấy trạng thái thật từ Core, nếu pending_payment thì hiện “Đang chờ xác nhận thanh toán”. Redirect không xác nhận thanh toán thành công.

## 5. E · Sơ đồ ghế, bảng giá và tiền Booking

### E1–E3 đã thống nhất ngày 15/12/2026

Nhi quản lý sơ đồ ghế và lưu quy tắc giá. Hiếu phụ trách xác định loại ngày và tính tiền trong Booking bằng hàm dùng chung. Thư dùng cùng quy tắc để kiểm tra ghế và hiển thị giá dự kiến.

| Mã                         | Quy tắc áp dụng                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **E1 · Ghế đôi**           | Một ghế đôi cho hai người là một dòng `seats` với `seat_type = couple`, có một `seatId` và tính một trong giới hạn 8 ID. Áp dụng `coupleMultiplier` một lần cho cả ghế. Giá trị mặc định là 2,1. Dữ liệu mẫu dùng hàng E cho ghế đôi.                                                                                                                                    |
| **E2 · Lối đi và ghế tắt** | Loại ghế `is_active = false`, giữ nguyên `col_number` gốc (`colNumber`). Trong từng hàng, tách cụm tại chỗ nhảy số cột do lối đi hoặc ghế tắt. Ví dụ A1–A3 và A5–A6 là hai cụm nếu A4 vắng mặt. Chọn A1, A2 sẽ để lẻ A3.                                                                                                                                                 |
| **E3 · Giá vé**            | `pricing_rules` có một dòng cho mỗi cặp `format` và `dayType`. Từ `startsAt` theo giờ Việt Nam, thứ Bảy và Chủ nhật là `weekend`, các ngày khác là `weekday`. Giá từng ghế là `Math.round(basePrice * multiplier + formatSurcharge)`. Hệ số thường là 1, VIP dùng `vipMultiplier`, đôi dùng `coupleMultiplier`. Cộng phụ thu một lần sau khi nhân rồi làm tròn đến đồng. |

### Cách Thư và Hiếu dùng dữ liệu


- Hiếu trả `GET /api/v1/showtimes/:showtimeId/seats` gồm id, rowLabel, colNumber, seatType, status (available, held, booked), expiresAt. Giữ số cột gốc và lọc ghế tắt. checked_in tính là booked. Đối chiếu mục 6 để nhận lượt của mình, không suy ra chủ từ held.
- Thư chuyển rowLabel, colNumber, seatType sang row, col, type và dùng cùng quy tắc ghế lẻ theo cụm trên SeatMap và API Hold theo E1–E2.
- Checkout lấy pricing từ mục 7 và combo của Nhi qua `GET /api/v1/combos?isActive=true`, đọc phân trang, đổi price thành unitPrice. Không chốt giá khi giữ ghế. Checkout tính tạm, Booking tính lại từ DB và lưu đơn giá cùng tổng tiền.
- Theo E3, chuẩn hóa chuỗi số từ DB trước khi tính, cộng giá combo × số lượng. Hiếu phụ trách hàm tính giá dùng chung.
- Thiếu quy tắc thì pricing = null, Checkout dừng thanh toán. Booking trả 409 PRICE_UNAVAILABLE trước khi tạo đơn.

**Ví dụ theo seed của Nhi** · Suất 2D ngày 17/12/2026 là thứ Năm. Hai ghế thường × 75.000đ, phụ thu 0đ, tổng vé 150.000đ. Thêm 2 Combo Solo × 65.000đ thì tổng đơn là 280.000đ. Các UUID trong mẫu chỉ dùng để dựng mock.

### Theo dõi khi tích hợp

- **Dữ liệu thử** · Seed trên `main` đã có phòng mẫu `Screen 3`: cột 6 được chừa làm lối đi; ghế B3 và D9 được đánh dấu không hoạt động. Dữ liệu gốc vẫn giữ số cột để đối chiếu quy tắc E2.
- **Kiểu cột tiền** · Trong schema trên `main`, `pricing_rules.base_price`, `pricing_rules.format_surcharge` và `combos.price` là `decimal(12,2)`; `booking_seats.seat_price` là `bigint`. Migration V22 trên `main` đổi `booking_combos.unit_price` sang `bigint`. Khi đọc DB, chuẩn hóa giá trị số trước khi tính và giữ phần thập phân của hệ số VIP, ghế đôi.
- **API dữ liệu** · `main` đã có `GET /api/v1/showtimes/:id` trả `pricing` (hoặc `null` nếu thiếu quy tắc giá), `GET /api/v1/showtimes/:showtimeId/seats` và `GET /api/v1/screens/:id/seats`. `GET /api/v1/pricing-rules` và `GET /api/v1/combos` có trên nhánh Pricing của Nhi, chưa có trên `main`. Checkout tiếp tục dùng `pricing` từ chi tiết suất ở mục 7.

## 6. GET /api/v1/seat-holds/active · Lượt giữ hiện tại

**Anh Thư (API Hold) → SeatMap và Checkout của Thư.** API này giúp Customer tiếp tục lượt giữ sau khi tải lại trang hoặc mở tab khác. Cũng dùng khi Customer đã có hold ở tình huống B.

**Header** · Gửi JWT của Customer hoặc X-Guest-Token còn hạn. Nếu có cả hai thì ưu tiên JWT. Không có body, query hay Idempotency-Key. Server xác định chủ từ thông tin xác thực.

**200 OK** · Trả `Cache-Control: no-store`. Nếu còn hold, dữ liệu giống kết quả tạo hold ở mục 1.

```json
{
  "data": {
    "holdId": "40d623da-a9bc-4780-ac52-292a1e76c003",
    "showtimeId": "b1254d8e-4433-45f8-aaa8-d52a91ff1001",
    "seatIds": [
      "e085c962-424a-41a8-8ee8-3d984f17c101",
      "e085c962-424a-41a8-8ee8-3d984f17c102"
    ],
    "expiresAt": "2026-12-17T12:10:00.000Z"
  }
}
```

Nếu chưa giữ ghế, đã nhả, đã hết hạn hoặc đã chuyển thành Booking, trả **200** với body sau:

```json
{"data": null}
```

**Lỗi** · 401 UNAUTHORIZED, INVALID_TOKEN, GUEST_TOKEN_INVALID hoặc GUEST_TOKEN_EXPIRED nếu thiếu hoặc sai thông tin xác thực. 403 FORBIDDEN nếu vai trò bị cấm. 429 RATE_LIMITED kèm Retry-After, 500 INTERNAL_SERVER_ERROR.

**Ghi chú** · Chỉ đọc hold còn hiệu lực của người gọi, không tạo mới hoặc gia hạn. Customer chờ khôi phục đăng nhập trước khi gọi. Guest còn token có thể tra cứu dù token còn dưới 10 phút. Guest mất token sau F5 vẫn chọn lại như đã thống nhất. API này không khôi phục combo hoặc thông tin form chưa lưu.

## 7. F · GET /api/v1/showtimes/:id · Chi tiết suất chiếu

**Hiếu → SeatMap và Checkout của Thư.** Dùng cả khi mở link trực tiếp hoặc tải lại.

**Request** · `:id` là UUID của suất. GET công khai, không cần header xác thực, không có body.

**200 OK** · Mẫu trường cần cho màn hình:

```json
{
  "data": {
    "id": "b1254d8e-4433-45f8-aaa8-d52a91ff1001",
    "movieId": "701a747f-955a-45eb-afbd-5f76bd8bd904",
    "movieTitle": "Mùa hè bên sông",
    "posterUrl": null,
    "cinemaId": "12173721-36f2-4102-b7d3-d248ce42d89e",
    "cinemaName": "CineVN Quận 1",
    "screenId": "03f56204-2891-4199-85e2-32bacb48053d",
    "screenName": "Phòng 2",
    "startsAt": "2026-12-17T13:00:00.000Z",
    "endsAt": "2026-12-17T15:00:00.000Z",
    "format": "2D",
    "status": "on_sale",
    "pricing": {"basePrice":75000,"formatSurcharge":0,"vipMultiplier":1.25,"coupleMultiplier":2.1}
  }
}
```

**Lỗi đề xuất** · 400 VALIDATION_ERROR khi ID sai định dạng, 404 SHOWTIME_NOT_FOUND khi không tìm thấy suất công khai, 429 RATE_LIMITED và 500 INTERNAL_SERVER_ERROR.

**Ghi chú** · Hiếu trả trạng thái thực của suất công khai (rạp và phòng hoạt động) kể cả khi ngừng bán. Nếu không còn on_sale, đã đến giờ chiếu hoặc API trả 404, Checkout dừng đặt và hướng dẫn chọn suất khác. Chỉ polling `GET /api/v1/showtimes/:showtimeId/seats` để cập nhật ghế.
