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
# Production service authentication

Set `SERVICE_TOKEN_PUBLIC_KEY_PEM` to a valid Ed25519 SPKI public key before
starting with `NODE_ENV=production`. Missing, placeholder and invalid keys stop
startup. Literal `\n` separators are accepted. Service JWTs must include
`iat` and `exp`, use the expected issuer/audience and be at most 60 seconds old.
