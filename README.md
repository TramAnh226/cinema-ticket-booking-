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
```bash
cp .env.example .env
node scripts/generate-ed25519-keys.mjs   # dán 2 khóa vào .env
docker compose up --build
```
* SPA: `http://localhost:5173`
* Swagger UI: `http://localhost:4000/api-docs`
* Mailpit UI: `http://localhost:8025`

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
