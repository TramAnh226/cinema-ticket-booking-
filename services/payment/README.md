# @cinema/payment (Dịch vụ Thanh toán giả lập)

## Chức năng
Khởi tạo phiên thanh toán giả lập, cho phép mô phỏng kết quả thanh toán (thành công/thất bại/hết hạn) và phát Webhook ký HMAC-SHA256 kèm `timestamp` và `event_id` về Core API.

## Endpoints
* `GET /health` — Kiểm tra trạng thái dịch vụ
* `POST /api/v1/payments/sessions` — Tạo phiên thanh toán (bảo vệ bằng `x-api-key` so sánh an toàn thời gian)

## Bảng dữ liệu (`cinema_payment`)
`payment_transactions`, `webhook_deliveries`.

## Kiểm thử
```bash
npm test --workspace=@cinema/payment
```
