# Cinema Ticket Booking System (CineVN)

Ứng dụng đặt vé xem phim trực tuyến theo kiến trúc hướng dịch vụ (**SOA**): 1 SPA React + 3 dịch vụ Express + PostgreSQL 17.

## Tài liệu dự án
* [Tổng quan hệ thống](docs/01-TONG-QUAN-HE-THONG.md)
* [Phân công 4 tuần cho 5 thành viên](docs/02-PHAN-CONG-4-TUAN.md)
* [Handoff cài đặt môi trường & quy trình Git](docs/03-HANDOFF-CAI-DAT-VA-CONG-VIEC.md)

## Thành phần hệ thống
* [packages/shared](packages/shared/README.md) — Schema Zod 4, quy tắc ghế lẻ, tính giá, định dạng `Intl`
* [apps/web](apps/web/README.md) — Front-end React 19 SPA
* [services/api](services/api/README.md) — Dịch vụ Lõi (Core API, Swagger UI, SSR `/share`)
* [services/payment](services/payment/README.md) — Dịch vụ Thanh toán giả lập & Webhook HMAC
* [services/notification](services/notification/README.md) — Dịch vụ Thông báo Email & Mã QR

## Khởi chạy nhanh bằng Docker Compose

Yêu cầu: Docker Desktop (Compose v2) và Node.js 22 (chỉ dùng để chạy script tạo khóa).

```bash
cp .env.example .env                      # PowerShell: Copy-Item .env.example .env
node scripts/generate-ed25519-keys.mjs   # dán 2 khóa vào .env (xem mục "Khóa Ed25519")
docker compose up --build
```

* SPA: `http://localhost:5173`
* Swagger UI: `http://localhost:4000/api-docs`
* Mailpit UI: `http://localhost:8025`

### Khóa Ed25519 (Core API gọi Notification Service)

Core API ký service token (hạn 60 giây) bằng khóa riêng; Notification Service xác minh bằng khóa công khai.

1. Chạy `node scripts/generate-ed25519-keys.mjs`.
2. Dán khóa riêng vào `SERVICE_TOKEN_PRIVATE_KEY_PEM` (Core API) và khóa công khai vào `SERVICE_TOKEN_PUBLIC_KEY_PEM` (Notification) trong `.env`, đúng định dạng của `.env.example` (đặt trong dấu nháy kép, xuống dòng viết `\n`).
3. Không commit `.env` hoặc khóa riêng.

Nếu bỏ qua bước này, hệ thống vẫn khởi động nhưng Core API **bỏ qua việc gửi email** (chỉ ghi cảnh báo `SERVICE_TOKEN_PRIVATE_KEY_PEM chưa cấu hình`). Tài khoản đăng ký mới sẽ không nhận được email xác thực nên không đăng nhập được.

### Biến môi trường

| Biến | Dịch vụ | Bắt buộc khi production | Mặc định (dev) | Ghi chú |
| :-- | :-- | :-- | :-- | :-- |
| `NODE_ENV` | tất cả | không | `development` | `production` bật kiểm tra bí mật bên dưới. Giữ `development` khi chạy Compose trên `http://localhost`. |
| `CORE_DATABASE_URL` | api | **có** | URL `core_user` trên `localhost` | Chuỗi kết nối PostgreSQL của Core API. |
| `JWT_ACCESS_SECRET` | api | **có** | giá trị dev | Tối thiểu 32 ký tự. |
| `PAYMENT_API_KEY` | api, payment | **có** | giá trị dev | Tối thiểu 16 ký tự; hai dịch vụ dùng cùng giá trị. |
| `PAYMENT_WEBHOOK_SECRET` | api, payment | **có** | giá trị dev | Tối thiểu 16 ký tự; hai dịch vụ dùng cùng giá trị (ký HMAC webhook). |
| `PAYMENT_DATABASE_URL` | payment | **có** | URL `payment_user` trên `localhost` | Chuỗi kết nối PostgreSQL của Payment. |
| `NOTIFICATION_DATABASE_URL` | notification | **có** | URL `notification_user` trên `localhost` | Chuỗi kết nối PostgreSQL của Notification. |
| `SERVICE_TOKEN_PRIVATE_KEY_PEM` | api | không | rỗng | Thiếu thì không gửi email (xem mục Khóa Ed25519). |
| `SERVICE_TOKEN_PUBLIC_KEY_PEM` | notification | không | rỗng | Khóa công khai tương ứng khóa riêng ở trên. |
| `CLIENT_ORIGIN` | api, payment | không | `http://localhost:5173` | Origin của SPA (CORS). Core API nhận nhiều origin, cách nhau bằng dấu phẩy. |
| `PUBLIC_API_URL` | api | không | `http://localhost:4000` | URL công khai của Core API. |
| `COOKIE_SECURE` | api | không | tắt | Chỉ giá trị `true` mới bật; đặt `true` khi chạy HTTPS. |
| `TRUST_PROXY` | api | không | `false` | Đặt khi chạy sau reverse proxy để giới hạn tốc độ theo IP đúng. |
| `CORE_API_INTERNAL_URL` | payment | không | `http://localhost:4000` | Địa chỉ Core API để gửi webhook (Compose đặt `http://api:4000`). |
| `PAYMENT_SERVICE_URL`, `NOTIFICATION_SERVICE_URL` | api | không | `http://localhost:4001`, `http://localhost:4002` | Địa chỉ nội bộ của hai dịch vụ (Compose dùng tên dịch vụ). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM` | notification | không | `localhost`, `1025`, `false`, tên người gửi mặc định | Mailpit khi chạy Compose; chưa hỗ trợ SMTP có xác thực. |
| `VITE_API_BASE_URL` | web | không | `http://localhost:4000/api/v1` | Build arg, nhúng vào bundle: không đặt bí mật ở đây. |

Danh sách đầy đủ kèm giá trị mẫu nằm ở `.env.example`.

### Chạy production và deploy cloud

* Khi `NODE_ENV=production`, mỗi dịch vụ **từ chối khởi động** nếu thiếu biến "bắt buộc" ở bảng trên hoặc còn dùng giá trị dev mặc định. Vì vậy phải điền giá trị ngẫu nhiên riêng cho các biến đó, kể cả khi dùng Compose.
* Trên cloud (HTTPS) đặt thêm `COOKIE_SECURE=true`, `CLIENT_ORIGIN` là URL thật của SPA và `TRUST_PROXY` theo hạ tầng.
* Mật khẩu PostgreSQL trong `docker-compose.yml` và `docker/postgres/init-databases.sql` là mật khẩu demo cho máy cục bộ; không dùng trên cloud.

## Kiểm thử & Chất lượng
```bash
npm install
npm run lint
npm test
npm run openapi:export
npm run openapi:lint
npm run build
```

## Tài khoản Demo (cập nhật sau Seed Tuần 1)
* `admin`: `admin@cinevn.local`
* `manager`: `manager.hcm@cinevn.local`
* `staff`: `staff.hcm@cinevn.local`
* `customer`: `customer@cinevn.local`
