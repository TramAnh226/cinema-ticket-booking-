# @cinema/api (Dịch vụ Lõi)

## Chức năng
Xử lý xác thực/phân quyền (JWT + Refresh token rotation), quản lý cụm rạp/phòng/phim/suất chiếu, giữ ghế & đặt vé, soát vé, thống kê, tài liệu hóa OpenAPI 3.1 và SSR cho trang chia sẻ.

## Endpoints chính (khung nền + lộ trình)
* `GET /health` — Kiểm tra trạng thái dịch vụ (thêm `?db=true` để kiểm tra PostgreSQL)
* `GET /api-docs` & `GET /openapi.json` — Tài liệu Swagger UI / OpenAPI 3.1
* `GET /share/movies/:slug` — Trang chia sẻ SSR
* `/api/v1/auth/*`, `/api/v1/movies/*`, `/api/v1/showtimes/*`, `/api/v1/bookings/*`, `/api/v1/admin/*`, `/api/v1/webhooks/payment`

## Bảng dữ liệu (`cinema_core`)
Migration và seed danh mục phim: xem [hướng dẫn catalog và bàn giao suất chiếu](src/db/README.md).

`users`, `refresh_tokens`, `cinema_staff_assignments`, `cinemas`, `screens`, `seats`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `combos`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_combos`, `processed_webhook_events`.

## Cấu trúc thư mục (`src/` theo MVC)
* `routes/` — Ánh xạ URL $\rightarrow$ middleware $\rightarrow$ controller (`api/v1.routes.js`, `share.routes.js`)
* `controllers/` — Xử lý request/response (`system.controller.js`, `share.controller.js`, `api/*.controller.js`)
* `models/` — Truy cập dữ liệu Knex và quy tắc từng thực thể (`system.model.js`, ...)
* `services/` — Nghiệp vụ phối hợp nhiều model hoặc gọi service ngoài
* `middlewares/` — Xác thực JWT/RBAC, validate Zod, bảo mật, xử lý lỗi
* `db/` — Kết nối Knex, migrations và seeds

## Kiểm thử
```bash
npm test --workspace=@cinema/api
npm run test:coverage --workspace=@cinema/api
```
