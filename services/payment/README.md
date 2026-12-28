# @cinema/payment (Dịch vụ Thanh toán giả lập)

## Chức năng

Khởi tạo phiên thanh toán giả lập, cho phép mô phỏng kết quả thanh toán (thành công/thất bại/hết hạn) và phát Webhook ký HMAC-SHA256 kèm `timestamp` và `event_id` về Core API.

## Endpoints

- `GET /health` — Kiểm tra trạng thái dịch vụ
- `GET /pay/:sessionId` — Trang thanh toán giả lập (HTML Sandbox)
- `POST /pay/:sessionId/simulate` — Mô phỏng kết quả thanh toán (`success` / `failed`) và phát Webhook về Core API
- `POST /api/v1/payments/sessions` — Tạo phiên thanh toán (bảo vệ bằng `x-api-key` so sánh an toàn thời gian)

Webhook được lưu bền vững trong `webhook_deliveries`; các lần gửi thất bại được thử lại tối đa 5 lần với backoff. Worker khôi phục cả lần gửi bị gián đoạn khi dịch vụ khởi động lại. Khi phiên hết hạn được phát hiện lúc mở trang thanh toán, dịch vụ cũng phát `payment.expired` về Core.

## Bảng dữ liệu (`cinema_payment`)

`payment_transactions`, `webhook_deliveries`.

## Cấu trúc thư mục (`src/` theo MVC)

- `routes/` — Ánh xạ endpoint (`api/v1.routes.js`, `pay.routes.js`)
- `controllers/` — Controller xử lý request/response (`system.controller.js`, `api/payment.controller.js`)
- `models/` — Truy vấn Knex cho `cinema_payment`
- `services/` — Xử lý phiên thanh toán và phát Webhook HMAC

## Kiểm thử

```bash
npm test --workspace=@cinema/payment
```

Để chạy thêm kiểm thử race với PostgreSQL thật, đặt `PAYMENT_TEST_DATABASE_URL` trỏ tới database test có quyền tạo/xóa schema, rồi chạy cùng lệnh trên.
