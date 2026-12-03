# @cinema/notification (Dịch vụ Thông báo & Vé điện tử)

## Chức năng
Xác thực lời gọi nội bộ bằng Service Token Ed25519 (hạn 60s, kiểm tra `aud` & `scope`), sinh mã QR cho vé điện tử và gửi email HTML (đã escape XSS) qua Nodemailer đến Mailpit/SMTP.

## Endpoints
* `GET /health` — Kiểm tra trạng thái dịch vụ
* `POST /api/v1/notifications/send` — Gửi thông báo (bảo vệ bằng `Authorization: Bearer <Ed25519_JWT>`)

## Bảng dữ liệu (`cinema_notification`)
`email_logs`.

## Kiểm thử
```bash
npm test --workspace=@cinema/notification
```
