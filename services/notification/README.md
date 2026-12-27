# @cinema/notification (Dịch vụ Thông báo & Vé điện tử)

## Chức năng
Xác thực lời gọi nội bộ bằng Service Token Ed25519 (hạn 60s, kiểm tra `aud` & `scope`), sinh mã QR cho vé điện tử và gửi email HTML (đã escape XSS) qua Nodemailer đến Mailpit/SMTP.

## Endpoints
* `GET /health` — Kiểm tra trạng thái dịch vụ
* `POST /api/v1/notifications/send` — Gửi thông báo (bảo vệ bằng `Authorization: Bearer <Ed25519_JWT>`)

## Bảng dữ liệu (`cinema_notification`)
`email_logs`.

## Cấu trúc thư mục (`src/` theo MVC)
* `routes/` — Ánh xạ endpoint (`api/v1.routes.js`)
* `controllers/` — Controller xử lý request/response (`system.controller.js`, `api/notification.controller.js`)
* `models/` — Truy vấn Knex cho `cinema_notification`
* `services/` — Tạo QR code, render email và gửi qua Nodemailer/Mailpit

## Kiểm thử
```bash
npm test --workspace=@cinema/notification
```
## Xác thực Service Token ở Production

Đặt biến `SERVICE_TOKEN_PUBLIC_KEY_PEM` thành khóa công khai Ed25519 định dạng SPKI hợp lệ trước khi khởi chạy với `NODE_ENV=production`. Khóa rỗng, placeholder hoặc sai định dạng sẽ chặn quá trình khởi động (fail-fast); hệ thống chấp nhận chuỗi có ký tự xuống dòng escape `\n`. Service JWT bắt buộc phải có claim `iat`, `exp`, đúng `iss`/`aud` và thời gian sống tối đa 60 giây.
