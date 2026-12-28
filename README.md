# Cinema Ticket Booking System (CineVN)

Hệ thống đặt vé xem phim trực tuyến theo kiến trúc hướng dịch vụ (**SOA**): **1 SPA React 19** (`apps/web`) + **3 dịch vụ Express 5** (`services/api`, `services/payment`, `services/notification`) + **PostgreSQL 17** theo mô hình **database-per-service** (3 cơ sở dữ liệu độc lập `cinema_core`, `cinema_payment`, `cinema_notification` được khởi tạo qua `docker/postgres/init-databases.sh`).

## Tài liệu dự án

- [Tổng quan hệ thống](docs/01-TONG-QUAN-HE-THONG.md)
- [Phân công 4 tuần cho 5 thành viên](docs/02-PHAN-CONG-4-TUAN.md)
- [Handoff cài đặt môi trường & quy trình Git](docs/03-HANDOFF-CAI-DAT-VA-CONG-VIEC.md)
- [Điều chỉnh phân công](docs/04-DIEU-CHINH-PHAN-CONG.md)
- [Yêu cầu nộp bài và báo cáo](docs/05-YEU-CAU-NOP-BAI-VA-BAO-CAO.md)
- [Hợp đồng API Hold & Checkout](docs/HOLD-CHECKOUT-API-CONTRACT.md)

## Thành phần hệ thống

- [packages/shared](packages/shared/README.md) — Schema Zod 4 dùng chung, hằng số, quy tắc ghế lẻ, tính giá và định dạng `Intl`
- [apps/web](apps/web/README.md) — Front-end SPA (React 19, Vite, Tailwind CSS, shadcn/ui)
- [services/api](services/api/README.md) — Dịch vụ Lõi (Core API, Swagger UI, SSR `/share`), DB `cinema_core`
- [services/payment](services/payment/README.md) — Dịch vụ Thanh toán giả lập & Webhook HMAC, DB `cinema_payment`
- [services/notification](services/notification/README.md) — Dịch vụ Thông báo Email & QR (xác thực Ed25519), DB `cinema_notification`

## Khởi chạy bằng Docker Compose

Yêu cầu: Docker Desktop (Docker Compose v2) và Node.js `>= 22.0.0` (để sinh khóa Ed25519).

```bash
cp .env.example .env
# (Windows PowerShell: Copy-Item .env.example .env)

node scripts/generate-ed25519-keys.mjs
# Dán 2 dòng SERVICE_TOKEN_PRIVATE_KEY_PEM và SERVICE_TOKEN_PUBLIC_KEY_PEM vừa in ra vào .env

docker compose up --build
```

- Khi khởi chạy, các service chạy một lần `api-migrate`, `payment-migrate`, `notification-migrate` sẽ tự động chạy Knex `migrate:latest` cho từng database. Riêng `api-migrate` còn chạy `seed:run` sau migration, trước khi `api` khởi động.
- Mật khẩu 3 user database (`core_user`, `payment_user`, `notification_user`) có thể cấu hình qua `CORE_DB_PASSWORD`, `PAYMENT_DB_PASSWORD`, `NOTIFICATION_DB_PASSWORD` trong `.env` (mặc định bằng giá trị dev trong `.env.example`). Chỉ dùng ký tự an toàn cho URL (tránh `@`, `:`, `/`, `?`, `#`, `%`); việc đổi 3 biến này chỉ có tác dụng khi khởi tạo mới với volume `postgres_data` trống (`docker compose down -v` nếu cần tạo lại ở môi trường dev).
- Không commit file `.env` lên Git.

## Seed dữ liệu mẫu

`docker compose up` tự chạy seed Core API qua `api-migrate`. Khi chạy dev ngoài Docker, chạy seed bằng lệnh bên dưới. Dữ liệu trong `services/api/src/db/seeds/` gồm:

- `010_master_data.js`: cụm rạp, phòng chiếu, ghế (có phòng mẫu lối đi và ghế tắt), quy tắc giá, combo.
- `020_catalog.js`: thể loại và danh mục phim.
- `030_demo_showtimes_bookings.js`: suất chiếu tương lai (2D/3D/IMAX, ngày thường/cuối tuần) và vé khách `DEMO0001`.
- `040_demo_users.js`: 5 tài khoản demo và phân công rạp cho manager/staff.
- `050_demo_booking_history.js`: 6 vé của hai customer ở hai rạp, gồm đã soát/hủy/hết hạn và vé tương lai; có snapshot giá ghế/combo cho lịch sử vé và dashboard. Đây là dữ liệu Core mô phỏng, không tạo giao dịch Payment hoặc gửi email.

Chi tiết dữ liệu, quy tắc chạy lại và cách kiểm chứng giao dịch thật: [Seed demo & smoke test](docs/DEMO-SEED-SMOKE.md).

Seed demo bị chặn khi `NODE_ENV=production`. Helper chỉ cho phép ngoại lệ khi tiến trình seed nhận `ALLOW_DEMO_SEED=true`; Compose mặc định không truyền biến này. Chỉ sử dụng dữ liệu và mật khẩu demo trong môi trường thử nghiệm riêng.

Chạy seed từ máy host (cần cài `npm install` và biến `CORE_DATABASE_URL` trong `.env` trỏ tới PostgreSQL đang chạy):

```bash
npm run seed --workspace=@cinema/api
```

> Hoặc chạy seed trực tiếp trong container `api` (đã kiểm chứng trên compose sạch với volume Postgres trống; chạy lặp lại không nhân đôi dữ liệu):

```bash
docker compose exec api ./node_modules/.bin/knex seed:run --knexfile services/api/src/db/knexfile.js
```

## Cổng dịch vụ mặc định

Theo `docker-compose.yml` và `.env.example`:

| Thành phần                            | Cổng mặc định                | Địa chỉ cục bộ                                   |
| ------------------------------------- | ---------------------------- | ------------------------------------------------ |
| Front-end SPA (`web`)                 | `5173` (`WEB_PORT`)          | `http://localhost:5173`                          |
| Core API (`api`)                      | `4000` (`API_PORT`)          | `http://localhost:4000` (`/health`, `/api-docs`) |
| Payment Service (`payment`)           | `4001` (`PAYMENT_PORT`)      | `http://localhost:4001` (`/health`)              |
| Notification Service (`notification`) | `4002` (`NOTIFICATION_PORT`) | `http://localhost:4002` (`/health`)              |
| Mailpit Web UI / SMTP (`mailpit`)     | `8025` / `1025`              | `http://localhost:8025`                          |
| PostgreSQL 17 (`postgres`)            | `5432` (`POSTGRES_PORT`)     | `localhost:5432`                                 |

## Chạy dev không cần Docker cho mã nguồn

Theo [docs/03-HANDOFF-CAI-DAT-VA-CONG-VIEC.md](docs/03-HANDOFF-CAI-DAT-VA-CONG-VIEC.md), cài đặt Node.js `>= 22` (`npm >= 10`), chạy `npm install`, tạo `.env` + khóa Ed25519 như trên, bật hạ tầng PostgreSQL và Mailpit rồi chạy từng workspace:

```bash
docker compose up -d postgres mailpit
npm run migrate --workspace=@cinema/api
npm run migrate --workspace=@cinema/payment
npm run migrate --workspace=@cinema/notification
npm run seed --workspace=@cinema/api
npm run dev:api
npm run dev:payment
npm run dev:notification
npm run dev:web
```

## Kiểm thử & Chất lượng mã

Các script ở `package.json` gốc:

```bash
npm install
npm run lint
npm run format:check
npm test
npm run test:coverage
npm run openapi:export
npm run openapi:lint
npm run build
```

## Tài khoản demo

Sau khi seed thành công, dùng mật khẩu chung **`CinemaDemo@2026`**:

| Email                         | Vai trò  | Phạm vi rạp            |
| ----------------------------- | -------- | ---------------------- |
| `admin@demo.cinema.local`     | admin    | Toàn hệ thống          |
| `manager@demo.cinema.local`   | manager  | Cinema Demo Quan 1     |
| `staff@demo.cinema.local`     | staff    | Cinema Demo Quan 1     |
| `customer1@demo.cinema.local` | customer | Tài khoản khách hàng 1 |
| `customer2@demo.cinema.local` | customer | Tài khoản khách hàng 2 |

Các tài khoản mới được kích hoạt và xác thực email sẵn. Seed tra theo email, chỉ thêm tài khoản chưa tồn tại và phân công rạp cho manager/staff vừa tạo trong cùng transaction. Chạy lại không đặt lại mật khẩu, vai trò, trạng thái hoặc phân công đã chỉnh; tài khoản có email trùng cũng được giữ nguyên. Hệ thống có 4 vai trò, được bao phủ bởi 5 tài khoản trên.

Kiểm thử seed tài khoản dùng PostgreSQL riêng với `BOOKING_TEST_DATABASE_URL` có tên DB kết thúc `_test`: chạy `npm run test:booking:db --workspace=@cinema/api`. Bộ test tạo/dọn schema riêng, kiểm tra đăng nhập đủ 5 tài khoản, phân công, chạy lại và rollback; CI đã chạy nhóm test này.
