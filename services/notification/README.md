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

## Gửi email qua Brevo HTTP API (tùy chọn cho Render Free)

Trên Render Free, outbound SMTP (cổng `25`/`465`/`587`) bị chặn nên có thể cấu hình thêm:

* `BREVO_API_KEY` — Khi có giá trị (sau `.trim()`), dịch vụ tự động gửi qua `POST https://api.brevo.com/v3/smtp/email` (HTTPS cổng `443`) và dùng `SMTP_FROM` làm `sender`. Khi để trống, giữ nguyên luồng Nodemailer SMTP/Mailpit.
* `BREVO_API_TIMEOUT_MS` — Timeout cho lời gọi Brevo HTTP API (ms, tùy chọn, mặc định `8000`).

## Gửi email qua HTTPS Webhook / Google Apps Script (tùy chọn, ưu tiên cao nhất)

Khi cả SMTP (bị chặn trên Render Free) lẫn Brevo đều chưa dùng được, có thể đặt thêm:

* `EMAIL_WEBHOOK_URL` — URL `https://` (hoặc `http://`) của Web App cầu nối gửi email (ví dụ Google Apps Script `MailApp.sendEmail`). Khi có giá trị (sau `.trim()`), dịch vụ ưu tiên dùng Webhook trước `BREVO_API_KEY` và Nodemailer SMTP.
* `EMAIL_WEBHOOK_SECRET` — Chuỗi bí mật gửi kèm trong body JSON (`secret`) để Web App xác thực nguồn gọi.
* `EMAIL_WEBHOOK_TIMEOUT_MS` — Timeout cho lời gọi Webhook (ms, tùy chọn, mặc định `8000`).

